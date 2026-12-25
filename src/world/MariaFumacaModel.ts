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

export interface RotatingAxle {
  group: THREE.Group;
  radius: number;
}

export interface SteamLocomotiveRig {
  axles: RotatingAxle[];
  driveRadius: number;
  crankRadius: number;
  couplingRods: { mesh: THREE.Object3D; side: -1 | 1 }[];
  crossheads: { mesh: THREE.Object3D; side: -1 | 1 }[];
  mainRods: { mesh: THREE.Object3D; side: -1 | 1 }[];
  pistonRods: { mesh: THREE.Object3D; side: -1 | 1 }[];
  bellPivot: THREE.Object3D;
  fireboxMat: THREE.MeshStandardMaterial;
  cylinderAnchors: THREE.Object3D[];
}

export interface MariaFumacaResult {
  group: THREE.Group;
  chimneyAnchor: THREE.Object3D;
  rig: SteamLocomotiveRig;
}

function createNumberPlateMaterial(text: string): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2d2522';
  ctx.fillRect(0, 0, 128, 64);
  ctx.strokeStyle = '#d4a448';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 56);
  ctx.fillStyle = '#f5d27a';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.45 });
}

function addCarBuffersAndCouplers(
  g: THREE.Group,
  halfLen: number,
  y: number,
  ironMat: THREE.Material,
  steelMat: THREE.Material,
  includeFront = true,
  includeRear = true,
): void {
  const ends: number[] = [];
  if (includeFront) ends.push(1);
  if (includeRear) ends.push(-1);
  const stemGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.03, 6);
  stemGeo.rotateX(Math.PI / 2);
  const padGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.01, 8);
  padGeo.rotateX(Math.PI / 2);
  const linkGeo = new THREE.BoxGeometry(0.036, 0.024, 0.045);

  for (const dir of ends) {
    const zBase = dir * halfLen;
    const coupler = new THREE.Mesh(linkGeo, ironMat);
    coupler.position.set(0, y - 0.008, zBase + dir * 0.02);
    g.add(coupler);
    for (const sx of [-0.09, 0.09]) {
      const stem = new THREE.Mesh(stemGeo, ironMat);
      stem.position.set(sx, y, zBase + dir * 0.014);
      const pad = new THREE.Mesh(padGeo, steelMat);
      pad.position.set(sx, y, zBase + dir * 0.031);
      g.add(stem, pad);
    }
  }
}

export function createMariaFumacaLocomotive(): MariaFumacaResult {
  const g = new THREE.Group();
  const axles: RotatingAxle[] = [];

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

  // Side running boards (passadiços) with thin brass outer edge trim & front boarding steps
  for (const side of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.4), woodMat);
    board.position.set(side * 0.135, 0.115, 0.04);
    board.castShadow = true;
    g.add(board);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.011, 0.404), brassMat);
    trim.position.set(side * 0.155, 0.115, 0.04);
    g.add(trim);

    // Front angled step linking the crimson buffer beam up to the running board
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.088), ironMat);
    step.position.set(side * 0.135, 0.098, 0.285);
    step.rotation.x = 0.34;
    g.add(step);
  }

  // Subtle wheel splashers (protective hoods) above the 3 drive wheels
  for (const wz of [0.08, -0.02, -0.12]) {
    for (const side of [-1, 1]) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.01, 0.072), crimsonMat);
      arch.position.set(side * 0.145, 0.112, wz);
      g.add(arch);
    }
  }

  // Front buffer beam + central coupler + grilled cowcatcher (limpa-trilhos)
  const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.038, 0.042), crimsonMat);
  frontBeam.position.set(0, 0.082, 0.345);
  g.add(frontBeam);

  const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.042, 0.055), ironMat);
  coupler.position.set(0, 0.072, 0.372);
  g.add(coupler);

  // Classic round front buffers (para-choques) + rear buffers/coupler
  addCarBuffersAndCouplers(g, 0.36, 0.082, ironMat, steelMat, true, false);
  addCarBuffersAndCouplers(g, 0.325, 0.072, ironMat, steelMat, false, true);

  // Curved front brake hose hanging cleanly beneath the front coupler
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.022, 0.072, 0.368),
    new THREE.Vector3(-0.032, 0.048, 0.376),
    new THREE.Vector3(-0.018, 0.03, 0.368),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 6, 0.006, 5, false), ironMat);
  g.add(hose);

  // Corner front marker lanterns on the buffer beam
  const markerGlowMat = new THREE.MeshStandardMaterial({
    color: 0xdfffe2,
    emissive: 0x62d985,
    emissiveIntensity: 1.05,
    roughness: 0.3,
  });
  for (const side of [-1, 1]) {
    const mPost = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.022, 0.014), ironMat);
    mPost.position.set(side * 0.138, 0.104, 0.346);
    g.add(mPost);
    const mBulb = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.022, 7), markerGlowMat);
    mBulb.position.set(side * 0.138, 0.122, 0.346);
    g.add(mBulb);
    const mCap = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.012, 6), brassMat);
    mCap.position.set(side * 0.138, 0.139, 0.346);
    g.add(mCap);
  }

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

  // Crisp "01" brass plaque centered neatly on lower smokebox front
  const plateMat = createNumberPlateMaterial('01');
  const frontPlaque = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.024, 0.008), plateMat);
  frontPlaque.position.set(0, 0.142, 0.337);
  g.add(frontPlaque);

  // Continuous curved brass handrail wrapping around the front face of the smokebox
  const frontRailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.118, 0.225, 0.23),
    new THREE.Vector3(-0.105, 0.228, 0.305),
    new THREE.Vector3(-0.068, 0.238, 0.338),
    new THREE.Vector3(0, 0.244, 0.343),
    new THREE.Vector3(0.068, 0.238, 0.338),
    new THREE.Vector3(0.105, 0.228, 0.305),
    new THREE.Vector3(0.118, 0.225, 0.23),
  ]);
  const frontRail = new THREE.Mesh(
    new THREE.TubeGeometry(frontRailCurve, 14, 0.0065, 6, false),
    brassMat,
  );
  g.add(frontRail);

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

  // Flared smokestack with vintage brass base collar and top rim ring
  const stackCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.022, 10), brassMat);
  stackCollar.position.set(0, 0.268, 0.255);
  g.add(stackCollar);

  const stackBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 0.115, 10), ironMat);
  stackBase.position.set(0, 0.315, 0.255);
  stackBase.castShadow = true;
  g.add(stackBase);

  const stackRim = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.036, 10), ironMat);
  stackRim.position.set(0, 0.382, 0.255);
  stackRim.castShadow = true;
  g.add(stackRim);

  const stackBrassLip = new THREE.Mesh(new THREE.TorusGeometry(0.049, 0.006, 6, 12), brassMat);
  stackBrassLip.rotation.x = Math.PI / 2;
  stackBrassLip.position.set(0, 0.399, 0.255);
  g.add(stackBrassLip);

  const chimneyAnchor = new THREE.Object3D();
  chimneyAnchor.position.set(0, 0.405, 0.255);
  g.add(chimneyAnchor);

  // Subtle side air/steam feed pipe tucked below the running boards
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.36, 6), brassMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 0.118, 0.132, 0.04);
    g.add(pipe);
    // Tiny mounting brackets along the pipe
    for (const pz of [-0.09, 0.04, 0.17]) {
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.014, 0.012), ironMat);
      clamp.position.set(side * 0.112, 0.132, pz);
      g.add(clamp);
    }
  }

  // Brass bell on yoke (animated pivot swings when pulling the whistle!)
  const bellYoke = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.012, 0.014), ironMat);
  bellYoke.position.set(0, 0.332, 0.155);
  g.add(bellYoke);
  for (const sx of [-0.032, 0.032]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.042, 0.012), ironMat);
    post.position.set(sx, 0.312, 0.155);
    g.add(post);
  }
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 0.326, 0.155);
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.044, 8), brassMat);
  bell.position.set(0, -0.022, 0);
  bellPivot.add(bell);
  g.add(bellPivot);

  // Small brass steam whistle pipe & double safety valves perched behind the brass dome
  const whistlePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.056, 7), brassMat);
  whistlePipe.position.set(0.048, 0.32, -0.072);
  g.add(whistlePipe);
  const whistleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 7), brassMat);
  whistleCap.position.set(0.048, 0.35, -0.072);
  g.add(whistleCap);

  for (const vx of [-0.02, 0.02]) {
    const valve = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.044, 6), brassMat);
    valve.position.set(vx, 0.304, -0.095);
    g.add(valve);
  }

  // Fine brass pull-rods connecting the bell yoke & whistle straight back into the cab
  const bellCord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.275, 4), brassMat);
  bellCord.rotation.x = Math.PI / 2;
  bellCord.position.set(-0.028, 0.318, 0.018);
  g.add(bellCord);
  const whistleCord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.06, 4), brassMat);
  whistleCord.rotation.x = Math.PI / 2;
  whistleCord.position.set(0.048, 0.318, -0.096);
  g.add(whistleCord);

  // Thin sand feed pipes curving cleanly OUTSIDE the boiler (radius >= 0.115 from y=0.19) down to the running board
  for (const side of [-1, 1]) {
    const sCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.042, 0.295, -0.04),
      new THREE.Vector3(side * 0.074, 0.278, -0.04),
      new THREE.Vector3(side * 0.108, 0.232, -0.04),
      new THREE.Vector3(side * 0.116, 0.175, -0.04),
      new THREE.Vector3(side * 0.12, 0.123, -0.04),
    ]);
    const sandPipe = new THREE.Mesh(
      new THREE.TubeGeometry(sCurve, 10, 0.005, 5, false),
      brassMat,
    );
    g.add(sandPipe);
  }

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

  const lampBezel = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0045, 6, 12), brassMat);
  lampBezel.position.set(0, 0.31, 0.362);
  g.add(lampBezel);

  // Driver's Cab (crimson with cream trim, arched barrel roof, flower boxes & glowing firebox)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.215, 0.21), crimsonMat);
  cab.position.set(0, 0.2, -0.22);
  cab.castShadow = true;
  g.add(cab);

  const cabLowerTrim = new THREE.Mesh(new THREE.BoxGeometry(0.292, 0.02, 0.22), brassMat);
  cabLowerTrim.position.set(0, 0.1, -0.22);
  g.add(cabLowerTrim);

  // Warm pulsing firebox door recessed slightly at the rear cab floor (visible when orbiting behind!)
  const fireboxFrame = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.072, 0.016), ironMat);
  fireboxFrame.position.set(0, 0.145, -0.324);
  g.add(fireboxFrame);
  const fireboxMat = new THREE.MeshStandardMaterial({
    color: 0xffaa44,
    emissive: 0xff621a,
    emissiveIntensity: 1.25,
    roughness: 0.4,
  });
  const fireboxGlow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.044, 0.012), fireboxMat);
  fireboxGlow.position.set(0, 0.145, -0.329);
  g.add(fireboxGlow);

  // Twin brass-framed front lookout windows facing forward above the boiler flanks
  for (const side of [-1, 1]) {
    const fFrame = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.056, 0.012), brassMat);
    fFrame.position.set(side * 0.095, 0.258, -0.115);
    g.add(fFrame);
    const fGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.014), glowMat);
    fGlass.position.set(side * 0.095, 0.258, -0.114);
    g.add(fGlass);
  }

  // Properly oriented barrel cab roof extruded straight along Z (zero rotation ambiguity!)
  const archW = 0.168;
  const archH = 0.042;
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-archW, 0);
  roofShape.quadraticCurveTo(0, archH * 2.0, archW, 0);
  roofShape.lineTo(archW, -0.012);
  roofShape.lineTo(-archW, -0.012);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: 0.262,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: 8,
  });
  roofGeo.translate(0, 0, -0.131);
  const roof = new THREE.Mesh(roofGeo, ironMat);
  roof.position.set(0, 0.312, -0.225);
  roof.castShadow = true;
  g.add(roof);

  // Clerestory roof vent seated squarely on the barrel crown
  const roofVentBase = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.018, 0.11), ironMat);
  roofVentBase.position.set(0, 0.354, -0.22);
  g.add(roofVentBase);
  const roofVent = new THREE.Mesh(new THREE.BoxGeometry(0.146, 0.012, 0.124), brassMat);
  roofVent.position.set(0, 0.366, -0.22);
  g.add(roofVent);

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x5c8549, roughness: 0.85, flatShading: true });
  const flowerColors = [0xe86b5e, 0xf2c14e, 0xf7efe1];
  const flowerMats = flowerColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true }),
  );
  const leafGeo = new THREE.DodecahedronGeometry(0.014, 0);
  const bloomGeo = new THREE.IcosahedronGeometry(0.009, 0);

  for (const side of [-1, 1]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.105, 0.115), creamMat);
    frame.position.set(side * 0.142, 0.222, -0.22);
    g.add(frame);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.078, 0.088), glowMat);
    glass.position.set(side * 0.144, 0.222, -0.22);
    g.add(glass);

    // Cute angled rain awning above each side cab window
    const awning = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.009, 0.128), ironMat);
    awning.position.set(side * 0.154, 0.28, -0.22);
    awning.rotation.z = side * -0.28;
    g.add(awning);

    const flowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.032, 0.095), woodMat);
    flowerBox.position.set(side * 0.152, 0.155, -0.22);
    g.add(flowerBox);

    // Tiny cozy greenery + blossoms tucked inside each cab window box
    for (let f = 0; f < 3; f++) {
      const fz = -0.248 + f * 0.028;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.set(side * 0.158, 0.175, fz);
      g.add(leaf);
      const bloom = new THREE.Mesh(bloomGeo, flowerMats[f % flowerMats.length]);
      bloom.position.set(side * 0.163, 0.184 + (f === 1 ? 0.005 : 0), fz);
      g.add(bloom);
    }

    // Side "01" number plate right under the cab flower box
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.064), plateMat);
    plate.position.set(side * 0.143, 0.122, -0.22);
    g.add(plate);

    // Rear cab grab handrail & boarding step
    const grab = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 6), brassMat);
    grab.position.set(side * 0.138, 0.16, -0.326);
    g.add(grab);
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 0.05), ironMat);
    step.position.set(side * 0.142, 0.044, -0.305);
    g.add(step);
  }

  // Animated side steam cylinders, slidebars, crosshead, piston & coupling/main rods
  const driveR = 0.052;
  const crankR = 0.026;
  const couplingRods: { mesh: THREE.Object3D; side: -1 | 1 }[] = [];
  const crossheads: { mesh: THREE.Object3D; side: -1 | 1 }[] = [];
  const mainRods: { mesh: THREE.Object3D; side: -1 | 1 }[] = [];
  const pistonRods: { mesh: THREE.Object3D; side: -1 | 1 }[] = [];
  const cylinderAnchors: THREE.Object3D[] = [];

  for (const side of [-1, 1] as const) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 10), greenMat);
    cyl.rotation.x = Math.PI / 2;
    cyl.position.set(side * 0.148, 0.085, 0.235);
    g.add(cyl);

    const cylAnchor = new THREE.Object3D();
    cylAnchor.position.set(side * 0.165, 0.055, 0.23);
    g.add(cylAnchor);
    cylinderAnchors.push(cylAnchor);

    const cylCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.014, 10), brassMat);
    cylCap.rotation.x = Math.PI / 2;
    cylCap.position.set(side * 0.148, 0.085, 0.292);
    g.add(cylCap);

    // Twin horizontal steel slidebars behind the cylinder
    for (const sy of [0.101, 0.069]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.008, 0.12), ironMat);
      bar.position.set(side * 0.156, sy, 0.142);
      g.add(bar);
    }

    // Sliding piston rod emerging from the cylinder rear
    const pistonRod = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.11, 6), steelMat);
    pistonRod.rotation.x = Math.PI / 2;
    pistonRod.position.set(side * 0.16, 0.085, 0.185);
    g.add(pistonRod);
    pistonRods.push({ mesh: pistonRod, side });

    // Crosshead guide block
    const crosshead = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.028, 0.028), brassMat);
    crosshead.position.set(side * 0.162, 0.085, 0.155);
    g.add(crosshead);
    crossheads.push({ mesh: crosshead, side });

    // Orbital horizontal coupling rod linking all 3 drive wheel crankpins (z = 0.08, -0.02, -0.12)
    const coupling = new THREE.Group();
    const cBar = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.236), steelMat);
    coupling.add(cBar);
    for (const pz of [-0.10, 0, 0.10]) {
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 8), brassMat);
      boss.rotation.z = Math.PI / 2;
      boss.position.set(0, 0, pz);
      coupling.add(boss);
    }
    coupling.position.set(side * 0.174, driveR - crankR, -0.02);
    g.add(coupling);
    couplingRods.push({ mesh: coupling, side });

    // Main connecting rod linking the sliding crosshead to the middle drive wheel crankpin
    const mainRod = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.015, 1.0), steelMat);
    mainRod.position.set(side * 0.178, 0.068, 0.06);
    mainRod.scale.z = 0.19;
    g.add(mainRod);
    mainRods.push({ mesh: mainRod, side });
  }

  // 2 small front pilot wheel pairs + 3 spoked crimson drive wheel pairs with crankpins & counterweights
  for (const wz of [0.275, 0.195]) {
    axles.push(addWheelPair(g, wz, 0.032, crimsonMat, steelMat, steelMat, false));
  }
  for (const wz of [0.08, -0.02, -0.12]) {
    axles.push(addWheelPair(g, wz, driveR, crimsonMat, brassMat, steelMat, true, crankR));
  }

  return {
    group: g,
    chimneyAnchor,
    rig: {
      axles,
      driveRadius: driveR,
      crankRadius: crankR,
      couplingRods,
      crossheads,
      mainRods,
      pistonRods,
      bellPivot,
      fireboxMat,
      cylinderAnchors,
    },
  };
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

  const steelMat = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    roughness: 0.32,
    metalness: 0.65,
  });
  addCarBuffersAndCouplers(g, 0.21, 0.065, ironMat, steelMat);
  const axles: RotatingAxle[] = [
    addWheelPair(g, 0.125, 0.045, ironMat, brassMat, steelMat, false),
    addWheelPair(g, -0.125, 0.045, ironMat, brassMat, steelMat, false),
  ];
  g.userData.wheelAxles = axles;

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

  const steelMat = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    roughness: 0.32,
    metalness: 0.65,
  });
  addCarBuffersAndCouplers(g, 0.23, 0.065, ironMat, steelMat);
  g.userData.wheelAxles = [
    addWheelPair(g, 0.135, 0.045, ironMat, brassMat, steelMat, false),
    addWheelPair(g, -0.135, 0.045, ironMat, brassMat, steelMat, false),
  ];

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

  const steelMat = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    roughness: 0.32,
    metalness: 0.65,
  });
  addCarBuffersAndCouplers(g, 0.24, 0.065, ironMat, steelMat);
  g.userData.wheelAxles = [
    addWheelPair(g, 0.14, 0.045, ironMat, brassMat, steelMat, false),
    addWheelPair(g, -0.14, 0.045, ironMat, brassMat, steelMat, false),
  ];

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

  const steelMat = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    roughness: 0.32,
    metalness: 0.65,
  });
  addCarBuffersAndCouplers(g, 0.24, 0.064, ironMat, steelMat);
  g.userData.wheelAxles = [
    addWheelPair(g, 0.14, 0.045, ironMat, brassMat, steelMat, false),
    addWheelPair(g, -0.14, 0.045, ironMat, brassMat, steelMat, false),
  ];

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

  const steelMat = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    roughness: 0.32,
    metalness: 0.65,
  });
  addCarBuffersAndCouplers(g, 0.24, 0.065, ironMat, steelMat);
  g.userData.wheelAxles = [
    addWheelPair(g, 0.14, 0.045, ironMat, brassMat, steelMat, false),
    addWheelPair(g, -0.14, 0.045, ironMat, brassMat, steelMat, false),
  ];

  return g;
}

function addWheelPair(
  group: THREE.Group,
  z: number,
  radius: number,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
  tireMat: THREE.Material = rimMat,
  isDriver = false,
  crankRadius = 0.026,
): RotatingAxle {
  const axleGroup = new THREE.Group();
  axleGroup.position.set(0, radius, z);

  // Connecting steel axle bar between left & right wheels
  const axleGeo = new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, 0.28, 6);
  axleGeo.rotateZ(Math.PI / 2);
  axleGroup.add(new THREE.Mesh(axleGeo, tireMat));

  // Flanged steel outer tire ring
  const tireGeo = new THREE.CylinderGeometry(radius, radius, 0.026, 12);
  tireGeo.rotateZ(Math.PI / 2);
  const flangeGeo = new THREE.CylinderGeometry(radius * 1.1, radius * 1.1, 0.008, 12);
  flangeGeo.rotateZ(Math.PI / 2);
  // Inner painted rim disc + contrasting spoke bars so rotation reads immediately
  const innerGeo = new THREE.CylinderGeometry(radius * 0.84, radius * 0.84, 0.029, 10);
  innerGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(radius * 0.36, radius * 0.36, 0.036, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.033, radius * 1.62, radius * 0.16);
  const cwGeo = new THREE.BoxGeometry(0.034, radius * 0.34, radius * 0.56);
  const pinGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.028, 7);
  pinGeo.rotateZ(Math.PI / 2);

  for (const side of [-1, 1] as const) {
    const sx = side * 0.145;
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(sx, 0, 0);
    tire.castShadow = true;

    const flange = new THREE.Mesh(flangeGeo, tireMat);
    flange.position.set(sx - side * 0.011, 0, 0);

    const inner = new THREE.Mesh(innerGeo, rimMat);
    inner.position.set(sx, 0, 0);

    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(sx, 0, 0);

    // 2 crossed contrasting spokes make the roll instantly readable even from afar
    const sp1 = new THREE.Mesh(spokeGeo, hubMat);
    sp1.position.set(sx, 0, 0);
    const sp2 = new THREE.Mesh(spokeGeo, hubMat);
    sp2.position.set(sx, 0, 0);
    sp2.rotation.x = Math.PI / 2;

    axleGroup.add(tire, flange, inner, hub, sp1, sp2);

    if (isDriver) {
      // Half-moon counterweight opposite the crankpin (classic steam wheel silhouette!)
      const cw = new THREE.Mesh(cwGeo, rimMat);
      cw.position.set(sx, radius * 0.56, 0);
      axleGroup.add(cw);

      // Eccentric brass crankpin at bottom (theta = 0 -> (0, -crankR, 0))
      const pin = new THREE.Mesh(pinGeo, hubMat);
      pin.position.set(sx + side * 0.022, -crankRadius, 0);
      axleGroup.add(pin);
    }
  }

  group.add(axleGroup);
  return { group: axleGroup, radius };
}
