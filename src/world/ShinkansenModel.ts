import * as THREE from 'three';

const PALETTE = {
  cream: 0xf2e9d8,
  creamShade: 0xe6dac2,
  sage: 0x617c4e,
  sageDark: 0x4f663e,
  terracotta: 0xa84b3e,
  gold: 0xe7bc68,
  glow: 0xffe29e,
  tailGlow: 0xd94b3d,
  charcoal: 0x3d3b38,
  slate: 0x6e6a64,
  glass: 0x2c3640,
  windowFrame: 0x5c5348,
  steel: 0x9aa0a6,
};

export interface ShinkansenResult {
  leadCar: THREE.Group;
  midCars: THREE.Group[];
  rearCar: THREE.Group;
}

interface Mats {
  cream: THREE.MeshStandardMaterial;
  creamShade: THREE.MeshStandardMaterial;
  sage: THREE.MeshStandardMaterial;
  sageDark: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  charcoal: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  windowFrame: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
}

function createMaterials(): Mats {
  return {
    cream: new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.72 }),
    creamShade: new THREE.MeshStandardMaterial({ color: PALETTE.creamShade, roughness: 0.78 }),
    sage: new THREE.MeshStandardMaterial({ color: PALETTE.sage, roughness: 0.76 }),
    sageDark: new THREE.MeshStandardMaterial({ color: PALETTE.sageDark, roughness: 0.8 }),
    terracotta: new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, roughness: 0.7 }),
    charcoal: new THREE.MeshStandardMaterial({ color: PALETTE.charcoal, roughness: 0.82 }),
    slate: new THREE.MeshStandardMaterial({ color: PALETTE.slate, roughness: 0.65, metalness: 0.25 }),
    glass: new THREE.MeshStandardMaterial({
      color: PALETTE.glass,
      roughness: 0.18,
      metalness: 0.45,
    }),
    windowFrame: new THREE.MeshStandardMaterial({ color: PALETTE.windowFrame, roughness: 0.78 }),
    steel: new THREE.MeshStandardMaterial({
      color: PALETTE.steel,
      roughness: 0.35,
      metalness: 0.65,
    }),
    headlight: new THREE.MeshStandardMaterial({
      color: 0xfff6d6,
      emissive: PALETTE.gold,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    }),
    taillight: new THREE.MeshStandardMaterial({
      color: 0xff8a7a,
      emissive: PALETTE.tailGlow,
      emissiveIntensity: 1.25,
      roughness: 0.25,
    }),
    windowGlow: new THREE.MeshStandardMaterial({
      color: 0xfff3cf,
      emissive: PALETTE.glow,
      emissiveIntensity: 0.78,
      roughness: 0.3,
    }),
  };
}

/**
 * Evaluates a point on the iconic N700S Shinkansen duckbill nose (flat wide bill +
 * concave side shoulders + raised central cockpit spine).
 * Shared by the STRAIGHT car body (`t = 0`), the nose loft, windshield, side stripes,
 * sage chin skirt and almond headlights so every junction is 100% seamless.
 */
function sampleNoseSurface(
  t: number,
  angle: number,
  length: number,
  maxHalfW: number,
  baseBottomY: number,
  baseTopY: number,
  offset = 0,
): THREE.Vector3 {
  const tc = THREE.MathUtils.clamp(t, 0, 1);

  // Width stays wide along the front bill like a duckbill paddle, rounding off right at the tip
  const w = Math.pow(1 - Math.pow(tc, 3.0), 0.44);

  // Classic N700S side profile:
  // drops sharply from the windshield down into a LOW, FLAT duckbill snout
  const heightSpan = baseTopY - baseBottomY;
  let dropFrac: number;
  if (tc < 0.14) {
    dropFrac = (tc / 0.14) * 0.04;
  } else if (tc < 0.46) {
    const u = (tc - 0.14) / 0.32;
    dropFrac = 0.04 + Math.pow(u, 1.25) * 0.44;
  } else {
    const u = (tc - 0.46) / 0.54;
    // Flattens out gently into the long low duckbill nose, then dips at the very front lip
    dropFrac = 0.48 + u * 0.3 + Math.pow(u, 3.6) * 0.14;
  }

  // Slight underside lift near the very tip of the duckbill
  const bY = baseBottomY + Math.pow(tc, 2.8) * 0.028 - offset * 0.35;
  const tY = baseTopY - dropFrac * heightSpan + offset;

  const hw = Math.max(0.005, maxHalfW * w + offset);
  const midY = (bY + tY) * 0.5;
  const halfH = Math.max(0.008, (tY - bY) * 0.5);

  const ca = Math.cos(angle);
  const sa = Math.sin(angle);

  // Rounded-box body (exp=0.58) blending into a wide, low, duckbill oval (exp=0.82)
  const exp = THREE.MathUtils.lerp(0.58, 0.82, tc);
  let x = Math.sign(ca) * Math.pow(Math.abs(ca), exp) * hw;
  let y = midY + Math.sign(sa) * Math.pow(Math.abs(sa), exp) * halfH;

  // Sculpted duckbill "shoulders" & raised central nose bridge (the signature N700S look!)
  if (sa > 0) {
    const absX = Math.abs(ca);
    // Soft raised spine running down the center of the bill
    const centerRidge = Math.exp(-Math.pow(absX / 0.58, 2)) * 0.016 * (1 - tc * 0.55);
    // Subtle cheek fullness near the outer headlight shoulders, flattening gently toward the center
    const cheekDip = Math.exp(-Math.pow((absX - 0.68) / 0.28, 2)) * 0.01 * Math.sin(tc * Math.PI);
    y += (centerRidge - cheekDip) * sa;
    // Slight wide flare of the lower duckbill cheeks mid-nose
    x *= 1 + 0.045 * Math.sin(tc * Math.PI) * (1 - sa * 0.7);
  } else {
    // Keep the underside flat and tucked cleanly above the bogie skirt
    y = Math.max(baseBottomY - offset * 0.4, y);
  }

  return new THREE.Vector3(x, y, tc * length);
}

/**
 * Generates a straight extruded car body mesh using the EXACT SAME cross-section
 * as `sampleNoseSurface(0, angle)` so the nose merges into the cabin with ZERO seam!
 */
function buildSeamlessCarBody(
  zMin: number,
  zMax: number,
  maxHalfW: number,
  baseBottomY: number,
  baseTopY: number,
  ringSegs = 28,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  for (const z of [zMin, zMax]) {
    for (let i = 0; i < ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const p = sampleNoseSurface(0, a, 0.4, maxHalfW, baseBottomY, baseTopY, 0);
      positions.push(p.x, p.y, z);
    }
  }

  // Side walls (outward winding)
  for (let i = 0; i < ringSegs; i++) {
    const iNext = (i + 1) % ringSegs;
    const b0 = ringSegs;
    indices.push(i, iNext, b0 + iNext);
    indices.push(i, b0 + iNext, b0 + i);
  }

  // Rear cap (zMin, normal -Z)
  const rearCenter = positions.length / 3;
  positions.push(0, (baseBottomY + baseTopY) * 0.5, zMin);
  for (let i = 0; i < ringSegs; i++) {
    const iNext = (i + 1) % ringSegs;
    indices.push(rearCenter, iNext, i);
  }

  // Front cap (zMax, normal +Z)
  const frontCenter = positions.length / 3;
  positions.push(0, (baseBottomY + baseTopY) * 0.5, zMax);
  for (let i = 0; i < ringSegs; i++) {
    const iNext = (i + 1) % ringSegs;
    indices.push(frontCenter, ringSegs + i, ringSegs + iNext);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved surface patch sitting strictly on `sampleNoseSurface`,
 * guaranteeing flush fit with zero Z-fighting or floating boxes.
 */
function buildNoseSurfacePatch(
  tMin: number,
  tMax: number,
  aMin: number,
  aMax: number,
  tSegs: number,
  aSegs: number,
  length: number,
  maxHalfW: number,
  baseBottomY: number,
  baseTopY: number,
  offset: number,
  roundCorners = 0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const cols = aSegs + 1;

  for (let r = 0; r <= tSegs; r++) {
    const u = r / tSegs;
    const t = THREE.MathUtils.lerp(tMin, tMax, u);
    // Optional gentle rounding/tapering toward the top/bottom corners of the patch
    const archShrink = roundCorners > 0 ? 1 - roundCorners * Math.pow(u * 2 - 1, 2) * 0.16 : 1;
    const aMid = (aMin + aMax) * 0.5;
    const aHalf = (aMax - aMin) * 0.5 * archShrink;

    for (let c = 0; c <= aSegs; c++) {
      const v = c / aSegs;
      const a = aMid + (v * 2 - 1) * aHalf;
      const p = sampleNoseSurface(t, a, length, maxHalfW, baseBottomY, baseTopY, offset);
      positions.push(p.x, p.y, p.z);
    }
  }

  for (let r = 0; r < tSegs; r++) {
    for (let c = 0; c < aSegs; c++) {
      const i0 = r * cols + c;
      const i1 = i0 + 1;
      const i2 = (r + 1) * cols + c;
      const i3 = i2 + 1;
      indices.push(i0, i1, i3);
      indices.push(i0, i3, i2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lofted sculpted Shinkansen nose extending along +Z, built directly from sampleNoseSurface.
 */
function buildSculptedNoseGeometry(
  length: number,
  maxHalfW: number,
  baseBottomY: number,
  baseTopY: number,
): THREE.BufferGeometry {
  const tSteps = [0.0, 0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.81, 0.9, 0.96, 0.995];
  const ringSegs = 28;
  const positions: number[] = [];
  const indices: number[] = [];

  for (const t of tSteps) {
    for (let i = 0; i < ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const p = sampleNoseSurface(t, a, length, maxHalfW, baseBottomY, baseTopY, 0);
      positions.push(p.x, p.y, p.z);
    }
  }

  for (let s = 0; s < tSteps.length - 1; s++) {
    const a0 = s * ringSegs;
    const b0 = (s + 1) * ringSegs;
    for (let i = 0; i < ringSegs; i++) {
      const iNext = (i + 1) % ringSegs;
      indices.push(a0 + i, a0 + iNext, b0 + iNext);
      indices.push(a0 + i, b0 + iNext, b0 + i);
    }
  }

  // Smooth rounded tip cap
  const tipCenterIdx = tSteps.length * ringSegs;
  const lastP = sampleNoseSurface(1.0, Math.PI * 0.5, length, maxHalfW, baseBottomY, baseTopY, 0);
  const lastB = sampleNoseSurface(1.0, Math.PI * 1.5, length, maxHalfW, baseBottomY, baseTopY, 0);
  positions.push(0, (lastP.y + lastB.y) * 0.5, length + 0.002);
  const lastRingStart = (tSteps.length - 1) * ringSegs;
  for (let i = 0; i < ringSegs; i++) {
    const iNext = (i + 1) % ringSegs;
    indices.push(lastRingStart + i, lastRingStart + iNext, tipCenterIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds a sleek low-poly bogie truck with 2 wheelsets resting on y = 0 at +/-0.145 rail gauge.
 */
function addBogie(group: THREE.Group, z: number, mats: Mats): void {
  const wheelR = 0.036;
  const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.024, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelR * 0.46, wheelR * 0.46, 0.028, 8);
  hubGeo.rotateZ(Math.PI / 2);

  for (const dz of [-0.048, 0.048]) {
    for (const sx of [-0.14, 0.14]) {
      const w = new THREE.Mesh(wheelGeo, mats.charcoal);
      w.position.set(sx, wheelR, z + dz);
      w.castShadow = true;
      const h = new THREE.Mesh(hubGeo, mats.steel);
      h.position.set(sx, wheelR, z + dz);
      group.add(w, h);
    }
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.27, 6), mats.charcoal);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(0, wheelR, z + dz);
    group.add(axle);
  }

  // Bogie side frames & spring pads
  for (const sx of [-0.12, 0.12]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.036, 0.165), mats.slate);
    frame.position.set(sx, 0.048, z);
    group.add(frame);
  }
  const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.032, 0.065), mats.charcoal);
  bolster.position.set(0, 0.056, z);
  group.add(bolster);
}

/**
 * Adds a rubber accordion gangway bellows coupler on a car end.
 */
function addBellows(group: THREE.Group, z: number, mats: Mats): void {
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.21, 0.042), mats.charcoal);
  b1.position.set(0, 0.185, z);
  group.add(b1);

  const rib = new THREE.Mesh(new THREE.BoxGeometry(0.224, 0.218, 0.014), mats.slate);
  rib.position.set(0, 0.185, z);
  group.add(rib);
}

/**
 * Adds recessed warm cozy passenger windows with dark frames along both sides of a car.
 */
function addSideWindows(
  group: THREE.Group,
  zPositions: number[],
  halfW: number,
  y: number,
  mats: Mats,
  w = 0.062,
  h = 0.066,
): void {
  for (const wz of zPositions) {
    for (const side of [-1, 1]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.012, h + 0.016, w + 0.016), mats.windowFrame);
      frame.position.set(side * (halfW + 0.001), y, wz);
      group.add(frame);

      const pane = new THREE.Mesh(new THREE.BoxGeometry(0.014, h, w), mats.windowGlow);
      pane.position.set(side * (halfW + 0.002), y, wz);
      group.add(pane);
    }
  }
}

/**
 * Adds a subtle passenger entry door panel with narrow window on both sides.
 */
function addSideDoor(group: THREE.Group, z: number, halfW: number, mats: Mats): void {
  for (const side of [-1, 1]) {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.2, 0.072), mats.creamShade);
    seam.position.set(side * (halfW + 0.001), 0.175, z);
    group.add(seam);

    const outline = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.206, 0.078), mats.windowFrame);
    outline.position.set(side * halfW, 0.175, z);
    group.add(outline);

    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.078, 0.036), mats.windowFrame);
    winFrame.position.set(side * (halfW + 0.002), 0.205, z);
    group.add(winFrame);

    const win = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.062, 0.024), mats.windowGlow);
    win.position.set(side * (halfW + 0.003), 0.205, z);
    group.add(win);
  }
}

/**
 * Adds continuous sage green lower skirt + terracotta red accent stripe along straight car sides.
 */
function addSideStripes(
  group: THREE.Group,
  zStart: number,
  zEnd: number,
  halfW: number,
  mats: Mats,
): void {
  const len = Math.abs(zEnd - zStart);
  const midZ = (zStart + zEnd) * 0.5;
  for (const side of [-1, 1]) {
    // Sage lower skirt band
    const sageBand = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.046, len), mats.sage);
    sageBand.position.set(side * (halfW + 0.001), 0.088, midZ);
    group.add(sageBand);

    // Cream thin separator line is naturally visible between bands
    // Terracotta main horizontal accent stripe
    const redBand = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.022, len), mats.terracotta);
    redBand.position.set(side * (halfW + 0.002), 0.132, midZ);
    group.add(redBand);

    // Subtle thin dark lower trim edge
    const darkTrim = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.009, len), mats.sageDark);
    darkTrim.position.set(side * (halfW + 0.002), 0.062, midZ);
    group.add(darkTrim);
  }
}

function addBeam(
  parent: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  thickness: number,
  mat: THREE.Material,
): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, thickness, len), mat);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.lookAt(b);
  parent.add(mesh);
}

/**
 * Builds the detailed low-poly single-arm roof pantograph from the design sheet,
 * using exact endpoint math so every strut, insulator and collector bar joins flush.
 */
function addPantograph(group: THREE.Group, z: number, mats: Mats): void {
  const p = new THREE.Group();
  p.position.set(0, 0.308, z);

  // Recessed roof mounting tray
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.18), mats.slate);
  tray.position.y = 0.008;
  p.add(tray);

  // 4 ceramic insulators sitting cleanly on tray
  for (const ix of [-0.048, 0.048]) {
    for (const iz of [-0.052, 0.052]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.013, 0.022, 8), mats.creamShade);
      ins.position.set(ix, 0.027, iz);
      p.add(ins);
    }
  }

  // Lower base frame resting directly on top of the insulators (y = 0.038..0.048)
  const baseFrame = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.01, 0.126), mats.charcoal);
  baseFrame.position.y = 0.043;
  p.add(baseFrame);

  // Exact articulated arm joints
  const baseZ = 0.028;
  const baseY = 0.048;
  const kneeZ = -0.052;
  const kneeY = 0.088;
  const headZ = 0.028;
  const headY = 0.128;

  for (const sx of [-0.034, 0.034]) {
    const a = new THREE.Vector3(sx, baseY, baseZ);
    const k = new THREE.Vector3(sx, kneeY, kneeZ);
    const h = new THREE.Vector3(sx, headY, headZ);
    addBeam(p, a, k, 0.009, mats.charcoal);
    addBeam(p, k, h, 0.0085, mats.charcoal);
  }

  // Knee elbow crossbar joined directly between left & right knees
  const elbow = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.01, 0.011), mats.steel);
  elbow.position.set(0, kneeY, kneeZ);
  p.add(elbow);

  // Collector head frame joined directly at (headY, headZ)
  const headBase = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.008, 0.032), mats.slate);
  headBase.position.set(0, headY + 0.003, headZ);
  p.add(headBase);

  for (const hz of [headZ - 0.014, headZ + 0.014]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.006, 0.009), mats.steel);
    strip.position.set(0, headY + 0.008, hz);
    p.add(strip);
  }

  group.add(p);
}

/**
 * Builds a sleek flush colored skirt mesh by sampling only the lower chin arc
 * of the sculpted nose slightly offset outward so it wraps the nose tip cleanly.
 */
function buildFlushNoseSkirt(
  length: number,
  maxHalfW: number,
  baseBottomY: number,
  baseTopY: number,
): THREE.BufferGeometry {
  return buildNoseSurfacePatch(
    0.0,
    0.96,
    Math.PI * 1.06,
    Math.PI * 1.94,
    9,
    16,
    length,
    maxHalfW,
    baseBottomY,
    baseTopY,
    0.0035,
    0,
  );
}

/**
 * Adds aerodynamic Shinkansen nose features strictly conforming to `sampleNoseSurface`:
 * - Flush sage green lower skirt wrapping under the rounded chin
 * - Curved wrap-around dark cockpit bezel + inset glossy slate windshield + wiper
 * - Tapered sweeping terracotta red cheek stripes
 * - Flush almond warm-gold headlights (or red taillights on the rear car)
 */
function addNoseDetails(
  group: THREE.Group,
  noseStartZ: number,
  noseLength: number,
  isRear: boolean,
  mats: Mats,
): void {
  const halfW = 0.142;
  const bottomY = 0.064;
  const topY = 0.312;

  const placePatch = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    if (isRear) geo.rotateY(Math.PI);
    geo.translate(0, 0, noseStartZ);
    const m = new THREE.Mesh(geo, mat);
    group.add(m);
    return m;
  };

  // 1. Flush sage green chin/skirt hugging the rounded lower nose
  const skirtMat = mats.sage.clone();
  skirtMat.side = THREE.DoubleSide;
  placePatch(buildFlushNoseSkirt(noseLength, halfW, bottomY, topY), skirtMat);

  // 2. Curved wrap-around dark cockpit bezel (compact N700S proportion)
  const bezelMat = mats.charcoal.clone();
  bezelMat.side = THREE.DoubleSide;
  placePatch(
    buildNoseSurfacePatch(0.16, 0.33, Math.PI * 0.31, Math.PI * 0.69, 6, 14, noseLength, halfW, bottomY, topY, 0.0045, 0.72),
    bezelMat,
  );

  // 3. Curved glossy windshield glass inset inside the bezel
  const glassMat = mats.glass.clone();
  glassMat.side = THREE.DoubleSide;
  placePatch(
    buildNoseSurfacePatch(0.18, 0.31, Math.PI * 0.34, Math.PI * 0.66, 5, 12, noseLength, halfW, bottomY, topY, 0.007, 0.68),
    glassMat,
  );

  // 4. Center windshield pillar flush with the curved glass
  placePatch(
    buildNoseSurfacePatch(0.175, 0.315, Math.PI * 0.488, Math.PI * 0.512, 4, 2, noseLength, halfW, bottomY, topY, 0.009, 0),
    bezelMat,
  );

  // 5. Sleek single windshield wiper resting directly on the curved glass
  const wA = sampleNoseSurface(0.3, Math.PI * 0.54, noseLength, halfW, bottomY, topY, 0.011);
  const wB = sampleNoseSurface(0.21, Math.PI * 0.6, noseLength, halfW, bottomY, topY, 0.011);
  if (isRear) {
    wA.z = -wA.z;
    wB.z = -wB.z;
  }
  wA.z += noseStartZ;
  wB.z += noseStartZ;
  addBeam(group, wA, wB, 0.0055, mats.charcoal);

  // 6. Tapered sweeping terracotta red cheek stripes + flush almond headlights
  const redMat = mats.terracotta.clone();
  redMat.side = THREE.DoubleSide;
  const lampMat = (isRear ? mats.taillight : mats.headlight).clone();
  lampMat.side = THREE.DoubleSide;

  for (const side of [-1, 1]) {
    const aStart = side === 1 ? -0.14 : Math.PI + 0.14;
    const aEnd = side === 1 ? -0.02 : Math.PI + 0.02;
    const aMin = Math.min(aStart, aEnd);
    const aMax = Math.max(aStart, aEnd);
    placePatch(
      buildNoseSurfacePatch(0.0, 0.58, aMin, aMax, 6, 3, noseLength, halfW, bottomY, topY, 0.0045, 0.45),
      redMat,
    );

    // Flush almond headlight bezel + warm glowing lens curving right into the nose cheek
    const laCenter = side === 1 ? Math.PI * 0.16 : Math.PI * 0.84;
    placePatch(
      buildNoseSurfacePatch(0.56, 0.77, laCenter - 0.18, laCenter + 0.18, 4, 6, noseLength, halfW, bottomY, topY, 0.005, 1.0),
      bezelMat,
    );
    placePatch(
      buildNoseSurfacePatch(0.58, 0.75, laCenter - 0.14, laCenter + 0.14, 4, 5, noseLength, halfW, bottomY, topY, 0.0075, 1.0),
      lampMat,
    );
  }
}

export function createShinkansenTrain(): ShinkansenResult {
  const mats = createMaterials();
  const halfW = 0.142;
  const bottomY = 0.064;
  const topY = 0.312;

  // ========== 1. LEAD CAR (Seamless cabin + N700S duckbill nose) ==========
  const leadCar = new THREE.Group();

  const leadBodyGeo = buildSeamlessCarBody(-0.31, 0.115, halfW, bottomY, topY);
  const leadBody = new THREE.Mesh(leadBodyGeo, mats.cream);
  leadBody.castShadow = true;
  leadBody.receiveShadow = true;
  leadCar.add(leadBody);

  // Undercarriage slab
  const leadChassis = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 0.56), mats.charcoal);
  leadChassis.position.set(0, 0.056, -0.02);
  leadCar.add(leadChassis);

  // Sculpted long N700S duckbill nose (+Z), seamlessly joined at z = 0.115
  const noseLen = 0.40;
  const noseGeo = buildSculptedNoseGeometry(noseLen, halfW, bottomY, topY);
  noseGeo.translate(0, 0, 0.115);
  const noseMesh = new THREE.Mesh(noseGeo, mats.cream);
  noseMesh.castShadow = true;
  noseMesh.receiveShadow = true;
  leadCar.add(noseMesh);

  addNoseDetails(leadCar, 0.115, noseLen, false, mats);
  addSideStripes(leadCar, -0.31, 0.118, halfW, mats);
  addSideDoor(leadCar, 0.02, halfW, mats);
  addSideWindows(leadCar, [-0.08, -0.17, -0.258], halfW, 0.212, mats, 0.058, 0.062);

  // Roof AC pod + subtle shroud
  const leadRoofPod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.018, 0.24), mats.creamShade);
  leadRoofPod.position.set(0, 0.318, -0.12);
  leadCar.add(leadRoofPod);

  addBogie(leadCar, 0.12, mats);
  addBogie(leadCar, -0.19, mats);
  addBellows(leadCar, -0.33, mats);

  // ========== 2. MIDDLE PASSENGER CARS (4 cars: pantograph on cars 2 & 5 like real N700S) ==========
  const buildMidCar = (withPantograph: boolean): THREE.Group => {
    const midCar = new THREE.Group();

    const midLen = 0.52;
    const midGeo = buildSeamlessCarBody(-midLen * 0.5, midLen * 0.5, halfW, bottomY, topY);
    const midBody = new THREE.Mesh(midGeo, mats.cream);
    midBody.castShadow = true;
    midBody.receiveShadow = true;
    midCar.add(midBody);

    const midChassis = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 0.48), mats.charcoal);
    midChassis.position.set(0, 0.056, 0);
    midCar.add(midChassis);

    addSideStripes(midCar, -midLen * 0.5, midLen * 0.5, halfW, mats);
    addSideDoor(midCar, 0.18, halfW, mats);
    addSideWindows(midCar, [0.075, -0.02, -0.115, -0.205], halfW, 0.212, mats, 0.06, 0.062);

    const midRoofPod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.22), mats.creamShade);
    if (withPantograph) {
      midRoofPod.position.set(0, 0.316, -0.11);
      midCar.add(midRoofPod);
      addPantograph(midCar, 0.11, mats);
    } else {
      midRoofPod.scale.set(1, 1, 1.55);
      midRoofPod.position.set(0, 0.316, 0);
      midCar.add(midRoofPod);
    }

    addBogie(midCar, 0.155, mats);
    addBogie(midCar, -0.155, mats);
    addBellows(midCar, midLen * 0.5 + 0.016, mats);
    addBellows(midCar, -midLen * 0.5 - 0.016, mats);
    return midCar;
  };

  const midCars = [
    buildMidCar(true),
    buildMidCar(false),
    buildMidCar(false),
    buildMidCar(true),
  ];

  // ========== 3. REAR TAIL CAR (Seamless cabin + N700S aerodynamic tail) ==========
  const rearCar = new THREE.Group();

  const rearBodyGeo = buildSeamlessCarBody(-0.085, 0.26, halfW, bottomY, topY);
  const rearBody = new THREE.Mesh(rearBodyGeo, mats.cream);
  rearBody.castShadow = true;
  rearBody.receiveShadow = true;
  rearCar.add(rearBody);

  const rearChassis = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 0.46), mats.charcoal);
  rearChassis.position.set(0, 0.056, 0.03);
  rearCar.add(rearChassis);

  // Mirror sculpted tail nose (-Z)
  const tailLen = 0.32;
  const tailGeo = buildSculptedNoseGeometry(tailLen, halfW, bottomY, topY);
  tailGeo.rotateY(Math.PI);
  tailGeo.translate(0, 0, -0.085);
  const tailMesh = new THREE.Mesh(tailGeo, mats.cream);
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  rearCar.add(tailMesh);

  addNoseDetails(rearCar, -0.085, tailLen, true, mats);
  addSideStripes(rearCar, -0.088, 0.26, halfW, mats);
  addSideDoor(rearCar, 0.18, halfW, mats);
  addSideWindows(rearCar, [0.08, -0.01], halfW, 0.212, mats, 0.058, 0.062);

  const rearRoofPod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.2), mats.creamShade);
  rearRoofPod.position.set(0, 0.316, 0.08);
  rearCar.add(rearRoofPod);

  addBogie(rearCar, 0.16, mats);
  addBogie(rearCar, -0.1, mats);
  addBellows(rearCar, 0.275, mats);

  return { leadCar, midCars, rearCar };
}
