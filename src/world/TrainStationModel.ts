import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PALETTE = {
  stucco: 0xefe6d5,
  woodDark: 0x5b3d28,
  woodMid: 0x8a5f40,
  woodLight: 0xb88f64,
  // Distinct slate-blue railway roof to stand out from terracotta cottages/bakeries
  roof: 0x4c6b7a,
  roofAlt: 0x3b5461,
  stone: 0x7c7b77,
  stoneLight: 0x9c9992,
  stoneDark: 0x5b5a57,
  moss: 0x769854,
  brass: 0xd6a64c,
  iron: 0x3b3d40,
  glow: 0xffc864,
  clockFace: 0xf7efe0,
  smoke: 0xf7f0e2,
  flowerPink: 0xe67c8e,
  flowerGold: 0xebb84d,
};

// Shared materials across all train station instances
const MATS = {
  stucco: new THREE.MeshStandardMaterial({ color: PALETTE.stucco, roughness: 0.88 }),
  woodDark: new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.88 }),
  woodMid: new THREE.MeshStandardMaterial({ color: PALETTE.woodMid, roughness: 0.85 }),
  woodLight: new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.85 }),
  roof: new THREE.MeshStandardMaterial({ color: PALETTE.roof, roughness: 0.72 }),
  roofAlt: new THREE.MeshStandardMaterial({ color: PALETTE.roofAlt, roughness: 0.76 }),
  stone: new THREE.MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.92 }),
  stoneLight: new THREE.MeshStandardMaterial({ color: PALETTE.stoneLight, roughness: 0.9 }),
  stoneDark: new THREE.MeshStandardMaterial({ color: PALETTE.stoneDark, roughness: 0.95 }),
  moss: new THREE.MeshStandardMaterial({ color: PALETTE.moss, roughness: 0.9 }),
  brass: new THREE.MeshStandardMaterial({ color: PALETTE.brass, roughness: 0.42, metalness: 0.55 }),
  iron: new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.6, metalness: 0.5 }),
  clockFace: new THREE.MeshStandardMaterial({ color: PALETTE.clockFace, roughness: 0.75 }),
  smoke: new THREE.MeshStandardMaterial({ color: PALETTE.smoke, roughness: 0.95, flatShading: true }),
  flowerPink: new THREE.MeshStandardMaterial({ color: PALETTE.flowerPink, roughness: 0.8 }),
  flowerGold: new THREE.MeshStandardMaterial({ color: PALETTE.flowerGold, roughness: 0.8 }),
  window: new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.95,
    roughness: 0.3,
  }),
};

const SMOKE_GEO = new THREE.IcosahedronGeometry(0.048, 0);

type MatKey = keyof typeof MATS;

export interface TrainStationResult {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  smokePuffs: THREE.Mesh[];
}

/**
 * Cozy Train Station — 2 tiles wide along local +X (anchor tile at x=0, partner tile at x=+1).
 * Front platform faces local +Z so adjacent rails run along the X axis at z=+1.
 */
export function createCozyTrainStation(): TrainStationResult {
  const g = new THREE.Group();
  const buckets: Record<MatKey, THREE.BufferGeometry[]> = {
    stucco: [],
    woodDark: [],
    woodMid: [],
    woodLight: [],
    roof: [],
    roofAlt: [],
    stone: [],
    stoneLight: [],
    stoneDark: [],
    moss: [],
    brass: [],
    iron: [],
    clockFace: [],
    smoke: [],
    flowerPink: [],
    flowerGold: [],
    window: [],
  };

  const push = (
    key: MatKey,
    geo: THREE.BufferGeometry,
    pos?: [number, number, number],
    rot?: [number, number, number],
  ): void => {
    if (rot) {
      geo.rotateX(rot[0]);
      geo.rotateY(rot[1]);
      geo.rotateZ(rot[2]);
    }
    if (pos) {
      geo.translate(pos[0], pos[1], pos[2]);
    }
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    if (nonIdx !== geo) geo.dispose();
    buckets[key].push(nonIdx);
  };

  // Visual center across the 2 tiles: x in [-0.5, 1.5] -> center = 0.5
  const cx = 0.5;
  const bodyW = 1.24;
  const bodyH = 0.32;
  const bodyD = 0.52;
  const bodyZ = -0.10;
  const baseH = 0.065;
  const eavesY = baseH + bodyH; // 0.385

  // ---------------------------------------------------------------------------
  // 1. Stone Foundation, Wooden Platform & Left Flagstone Apron
  // ---------------------------------------------------------------------------
  push('stone', new THREE.BoxGeometry(bodyW + 0.08, baseH, bodyD + 0.06), [cx, baseH / 2, bodyZ]);
  push('stoneLight', new THREE.BoxGeometry(bodyW + 0.10, 0.02, bodyD + 0.08), [cx, baseH, bodyZ]);

  // Main wooden platform deck along +Z front
  const platW = 1.52;
  const platD = 0.34;
  const platZ = 0.31;
  push('stoneDark', new THREE.BoxGeometry(platW + 0.04, 0.028, platD + 0.02), [cx, 0.014, platZ]);
  push('woodMid', new THREE.BoxGeometry(platW, 0.032, platD), [cx, 0.044, platZ]);
  push('woodLight', new THREE.BoxGeometry(platW + 0.02, 0.02, 0.04), [cx, 0.052, platZ + platD / 2 - 0.01]);
  for (let i = -5; i <= 5; i++) {
    push('woodDark', new THREE.BoxGeometry(0.008, 0.006, platD - 0.04), [cx + i * 0.13, 0.062, platZ - 0.01]);
  }

  // Stone entry slab right in front of the double door
  push('stoneLight', new THREE.BoxGeometry(0.28, 0.01, 0.24), [cx, 0.063, 0.28]);

  // Left stone flagstone apron
  push('stone', new THREE.BoxGeometry(0.24, 0.048, 0.56), [-0.24, 0.024, 0.12]);
  const pavers: [number, number, number, number][] = [
    [-0.27, 0.31, 0.11, 0.08],
    [-0.17, 0.29, 0.08, 0.09],
    [-0.28, 0.19, 0.09, 0.10],
    [-0.18, 0.16, 0.09, 0.08],
    [-0.26, 0.05, 0.10, 0.09],
    [-0.17, 0.02, 0.08, 0.09],
  ];
  for (const [px, pz, pw, pd] of pavers) {
    push('stoneLight', new THREE.BoxGeometry(pw, 0.01, pd), [px, 0.05, pz]);
  }

  // ---------------------------------------------------------------------------
  // 2. Main Stucco Body & Gabled Side Walls
  // ---------------------------------------------------------------------------
  push('stucco', new THREE.BoxGeometry(bodyW, bodyH, bodyD), [cx, baseH + bodyH / 2, bodyZ]);

  const gableH = 0.24;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-bodyD / 2, 0);
  gableShape.lineTo(bodyD / 2, 0);
  gableShape.lineTo(0, gableH);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: bodyW, bevelEnabled: false });
  push('stucco', gableGeo, [cx - bodyW / 2, eavesY, bodyZ], [0, Math.PI / 2, 0]);

  // Half-timbering (enxaimel) posts, beams & gable braces
  const frontWallZ = bodyZ + bodyD / 2;
  const backWallZ = bodyZ - bodyD / 2;
  for (const sx of [cx - bodyW / 2, cx + bodyW / 2]) {
    push('woodDark', new THREE.BoxGeometry(0.03, bodyH, 0.03), [sx, baseH + bodyH / 2, frontWallZ]);
    push('woodDark', new THREE.BoxGeometry(0.03, bodyH, 0.03), [sx, baseH + bodyH / 2, backWallZ]);
    push('woodDark', new THREE.BoxGeometry(0.032, 0.028, bodyD + 0.02), [sx, eavesY, bodyZ]);
    // Gable king post + collar beam + diagonal struts
    push('woodDark', new THREE.BoxGeometry(0.028, gableH - 0.02, 0.028), [sx, eavesY + (gableH - 0.02) / 2, bodyZ]);
    push('woodDark', new THREE.BoxGeometry(0.028, 0.024, bodyD * 0.54), [sx, eavesY + gableH * 0.44, bodyZ]);
    for (const side of [-1, 1]) {
      push(
        'woodDark',
        new THREE.BoxGeometry(0.024, 0.155, 0.024),
        [sx, eavesY + 0.068, bodyZ + side * 0.115],
        [side * 0.72, 0, 0],
      );
    }
  }

  // Front & back vertical studs + horizontal lintel beam
  for (const wz of [frontWallZ + 0.008, backWallZ - 0.008]) {
    push('woodDark', new THREE.BoxGeometry(bodyW + 0.03, 0.026, 0.024), [cx, eavesY, wz]);
    for (const ox of [-0.36, -0.15, 0.15, 0.36]) {
      push('woodDark', new THREE.BoxGeometry(0.024, bodyH, 0.022), [cx + ox, baseH + bodyH / 2, wz]);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Slate-Blue Gabled Roof + Flush Trim & Subtle Moss
  // ---------------------------------------------------------------------------
  const roofLen = bodyW + 0.18;
  const slopeAngle = Math.atan2(gableH, bodyD / 2); // ~0.745 rad (lower, cozier pitch)
  const slopeLen = Math.hypot(bodyD / 2 + 0.08, gableH + 0.02) + 0.02;
  const peakY = eavesY + gableH; // 0.625

  for (const side of [-1, 1]) {
    const midZ = bodyZ + side * ((bodyD / 2) * 0.55);
    const midY = eavesY + gableH * 0.47 + 0.02;
    push(
      'roof',
      new THREE.BoxGeometry(roofLen, 0.044, slopeLen),
      [cx, midY, midZ],
      [side * slopeAngle, 0, 0],
    );
    // Horizontal slate course seam strips flush with the slope
    for (const frac of [-0.22, 0.18]) {
      const zOff = side * frac * slopeLen * Math.cos(slopeAngle);
      const yOff = -frac * slopeLen * Math.sin(slopeAngle) + 0.023;
      push(
        'roofAlt',
        new THREE.BoxGeometry(roofLen + 0.01, 0.012, 0.06),
        [cx, midY + yOff, midZ + zOff],
        [side * slopeAngle, 0, 0],
      );
    }
    // Bargeboards at gable ends
    for (const endX of [cx - roofLen / 2 + 0.02, cx + roofLen / 2 - 0.02]) {
      push(
        'woodDark',
        new THREE.BoxGeometry(0.036, 0.052, slopeLen + 0.02),
        [endX, midY - 0.004, midZ],
        [side * slopeAngle, 0, 0],
      );
    }
  }
  // Ridge beam cap
  push('roofAlt', new THREE.BoxGeometry(roofLen + 0.03, 0.048, 0.068), [cx, peakY + 0.028, bodyZ]);

  // Subtle moss patches sitting flush on roof slopes (offset along slope normal)
  const mossOffset = 0.024;
  const mossPatches: [number, number, number, number, number, number][] = [
    [cx - 0.36, eavesY + 0.145 + mossOffset, bodyZ + 0.14 + 0.015, 0.15, 0.018, 0.09],
    [cx + 0.32, eavesY + 0.105 + mossOffset, bodyZ + 0.21 + 0.015, 0.13, 0.018, 0.08],
    [cx - 0.42, eavesY + 0.14 + mossOffset, bodyZ - 0.15 - 0.015, 0.14, 0.018, 0.09],
  ];
  for (const [mx, my, mz, mw, mh, md] of mossPatches) {
    const side = mz > bodyZ ? 1 : -1;
    push('moss', new THREE.BoxGeometry(mw, mh, md), [mx, my, mz], [side * slopeAngle, 0.12, 0]);
  }

  // ---------------------------------------------------------------------------
  // 4. Central Clock Dormer (Front-facing gabled peak with clock face & hands)
  // ---------------------------------------------------------------------------
  const dormerW = 0.30;
  const dormerD = 0.28;
  const dormerZ = frontWallZ - 0.05;
  const dormerBaseY = eavesY + 0.01;
  const dormerWallH = 0.15;
  const dormerPeakH = 0.135;

  push('stucco', new THREE.BoxGeometry(dormerW, dormerWallH, dormerD), [cx, dormerBaseY + dormerWallH / 2, dormerZ]);

  const dGableShape = new THREE.Shape();
  dGableShape.moveTo(-dormerW / 2, 0);
  dGableShape.lineTo(dormerW / 2, 0);
  dGableShape.lineTo(0, dormerPeakH);
  dGableShape.closePath();
  const dGableGeo = new THREE.ExtrudeGeometry(dGableShape, { depth: dormerD, bevelEnabled: false });
  push('stucco', dGableGeo, [cx, dormerBaseY + dormerWallH, dormerZ - dormerD / 2]);

  const dFrontZ = dormerZ + dormerD / 2 + 0.006;
  for (const sx of [-dormerW / 2, dormerW / 2]) {
    push('woodDark', new THREE.BoxGeometry(0.024, dormerWallH, 0.022), [cx + sx, dormerBaseY + dormerWallH / 2, dFrontZ]);
  }
  push('woodDark', new THREE.BoxGeometry(dormerW + 0.03, 0.022, 0.024), [cx, dormerBaseY + dormerWallH, dFrontZ]);

  const dSlopeAng = Math.atan2(dormerPeakH, dormerW / 2);
  const dSlopeLen = Math.hypot(dormerW / 2 + 0.05, dormerPeakH + 0.025) + 0.015;
  for (const sx of [-1, 1]) {
    push(
      'roofAlt',
      new THREE.BoxGeometry(dSlopeLen, 0.036, dormerD + 0.08),
      [cx + sx * (dormerW / 4 + 0.02), dormerBaseY + dormerWallH + dormerPeakH * 0.48 + 0.012, dormerZ + 0.01],
      [0, 0, -sx * dSlopeAng],
    );
    push(
      'woodDark',
      new THREE.BoxGeometry(dSlopeLen + 0.02, 0.044, 0.026),
      [cx + sx * (dormerW / 4 + 0.02), dormerBaseY + dormerWallH + dormerPeakH * 0.48 + 0.006, dormerZ + dormerD / 2 + 0.04],
      [0, 0, -sx * dSlopeAng],
    );
  }
  push('roofAlt', new THREE.BoxGeometry(0.054, 0.038, dormerD + 0.10), [cx, dormerBaseY + dormerWallH + dormerPeakH + 0.016, dormerZ + 0.01]);

  // Station clock on the front of the dormer
  const clockY = dormerBaseY + dormerWallH * 0.72;
  const clockZ = dFrontZ + 0.012;
  push('brass', new THREE.CylinderGeometry(0.10, 0.10, 0.022, 16), [cx, clockY, clockZ], [Math.PI / 2, 0, 0]);
  push('woodDark', new THREE.CylinderGeometry(0.089, 0.089, 0.024, 16), [cx, clockY, clockZ + 0.002], [Math.PI / 2, 0, 0]);
  push('clockFace', new THREE.CylinderGeometry(0.079, 0.079, 0.026, 16), [cx, clockY, clockZ + 0.004], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    push(
      'iron',
      new THREE.BoxGeometry(0.009, 0.018, 0.01),
      [cx + Math.sin(a) * 0.06, clockY + Math.cos(a) * 0.06, clockZ + 0.017],
      [0, 0, -a],
    );
  }
  push('iron', new THREE.BoxGeometry(0.009, 0.046, 0.01), [cx - 0.012, clockY + 0.015, clockZ + 0.019], [0, 0, 0.65]);
  push('iron', new THREE.BoxGeometry(0.007, 0.06, 0.01), [cx + 0.016, clockY + 0.02, clockZ + 0.02], [0, 0, -0.68]);

  // ---------------------------------------------------------------------------
  // 5. Stone Chimney (Right slope) + Aligned Low-Poly Smoke Puffs
  // ---------------------------------------------------------------------------
  const chimX = cx + 0.36;
  const chimZ = bodyZ + 0.04;
  const chimTopY = peakY + 0.11; // ~0.735
  push('stone', new THREE.BoxGeometry(0.135, 0.24, 0.135), [chimX, chimTopY - 0.12, chimZ]);
  push('stoneLight', new THREE.BoxGeometry(0.168, 0.036, 0.168), [chimX, chimTopY, chimZ]);
  push('stoneDark', new THREE.BoxGeometry(0.098, 0.024, 0.098), [chimX, chimTopY + 0.016, chimZ]);

  const smokeBaseY = chimTopY + 0.055;
  const smokePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(SMOKE_GEO, MATS.smoke);
    puff.position.set(chimX, smokeBaseY + i * 0.075, chimZ);
    puff.userData = {
      baseX: chimX,
      baseY: smokeBaseY,
      baseZ: chimZ,
      offset: i / 3,
    };
    puff.castShadow = false;
    g.add(puff);
    smokePuffs.push(puff);
  }

  // ---------------------------------------------------------------------------
  // 6. Covered Platform Awning & Support Posts (exact same width as main roof)
  // ---------------------------------------------------------------------------
  const awnW = roofLen;
  const awnD = 0.40;
  const awnY = baseH + 0.285;
  const awnZ = frontWallZ + 0.125;
  const awnSlope = 0.28;

  // Slightly overlap the back of the awning under the main roof eave so there is zero gap
  push('roof', new THREE.BoxGeometry(awnW, 0.038, awnD), [cx, awnY, awnZ], [awnSlope, 0, 0]);
  // Transition flashing strip along the eave joint to hide any hairline seam
  push('roofAlt', new THREE.BoxGeometry(awnW + 0.008, 0.032, 0.048), [cx, eavesY - 0.028, frontWallZ + 0.022]);
  // Front fascia trim + awning header beam
  push('roofAlt', new THREE.BoxGeometry(awnW + 0.014, 0.024, 0.038), [cx, awnY - 0.05, awnZ + awnD / 2 - 0.018]);
  push('woodDark', new THREE.BoxGeometry(awnW - 0.06, 0.028, 0.028), [cx, awnY - 0.052, frontWallZ + 0.25]);
  // Moss tuft cleanly on top of the awning
  push('moss', new THREE.BoxGeometry(0.11, 0.018, 0.075), [cx - 0.42, awnY + 0.02, awnZ + 0.05], [awnSlope, 0.1, 0]);

  const postXs = [cx - 0.62, cx - 0.18, cx + 0.18, cx + 0.62];
  const postTopY = awnY - 0.052;
  const postBotY = 0.06;
  const postH = postTopY - postBotY;
  for (const px of postXs) {
    push('stoneLight', new THREE.BoxGeometry(0.064, 0.036, 0.064), [px, postBotY + 0.018, frontWallZ + 0.25]);
    push('woodMid', new THREE.BoxGeometry(0.038, postH, 0.038), [px, postBotY + postH / 2, frontWallZ + 0.25]);
    push('woodDark', new THREE.BoxGeometry(0.018, 0.07, 0.018), [px, postTopY - 0.045, frontWallZ + 0.22], [0.7, 0, 0]);
  }

  // ---------------------------------------------------------------------------
  // 7. Front Double Door, Ticket Window, Poster Board & Hanging Lanterns
  // ---------------------------------------------------------------------------
  const doorW = 0.18;
  const doorH = 0.20;
  push('woodDark', new THREE.BoxGeometry(doorW + 0.04, doorH + 0.026, 0.03), [cx, baseH + doorH / 2, frontWallZ + 0.012]);
  push('woodMid', new THREE.BoxGeometry(doorW, doorH, 0.036), [cx, baseH + doorH / 2, frontWallZ + 0.018]);
  push('woodDark', new THREE.BoxGeometry(0.01, doorH, 0.04), [cx, baseH + doorH / 2, frontWallZ + 0.02]);
  for (const dx of [-0.044, 0.044]) {
    push('window', new THREE.BoxGeometry(0.052, 0.068, 0.04), [cx + dx, baseH + doorH * 0.68, frontWallZ + 0.018]);
    push('brass', new THREE.BoxGeometry(0.012, 0.02, 0.018), [cx + dx * 0.35, baseH + 0.095, frontWallZ + 0.04]);
  }

  const tWinX = cx + 0.36;
  push('woodDark', new THREE.BoxGeometry(0.19, 0.145, 0.03), [tWinX, baseH + 0.155, frontWallZ + 0.012]);
  push('window', new THREE.BoxGeometry(0.145, 0.105, 0.036), [tWinX, baseH + 0.155, frontWallZ + 0.016]);
  push('woodDark', new THREE.BoxGeometry(0.15, 0.01, 0.042), [tWinX, baseH + 0.155, frontWallZ + 0.018]);
  push('woodDark', new THREE.BoxGeometry(0.01, 0.11, 0.042), [tWinX, baseH + 0.155, frontWallZ + 0.018]);
  push('woodMid', new THREE.BoxGeometry(0.23, 0.024, 0.088), [tWinX, baseH + 0.085, frontWallZ + 0.042]);

  push('woodDark', new THREE.BoxGeometry(0.085, 0.105, 0.022), [cx + 0.19, baseH + 0.165, frontWallZ + 0.016]);
  push('clockFace', new THREE.BoxGeometry(0.068, 0.085, 0.024), [cx + 0.19, baseH + 0.165, frontWallZ + 0.018]);

  for (const lx of [cx - 0.36, cx + 0.36]) {
    const lz = frontWallZ + 0.22;
    const ly = postTopY - 0.062;
    push('iron', new THREE.BoxGeometry(0.011, 0.045, 0.011), [lx, ly + 0.038, lz]);
    push('iron', new THREE.BoxGeometry(0.046, 0.014, 0.046), [lx, ly + 0.012, lz]);
    push('window', new THREE.BoxGeometry(0.036, 0.044, 0.036), [lx, ly - 0.014, lz]);
    push('iron', new THREE.BoxGeometry(0.044, 0.01, 0.044), [lx, ly - 0.038, lz]);
  }

  // Hanging station sign off the right corner post
  const signPostX = cx + 0.62;
  const signZ = frontWallZ + 0.25;
  push('iron', new THREE.BoxGeometry(0.17, 0.013, 0.013), [signPostX + 0.085, postTopY - 0.032, signZ]);
  push('iron', new THREE.BoxGeometry(0.01, 0.035, 0.01), [signPostX + 0.055, postTopY - 0.055, signZ]);
  push('iron', new THREE.BoxGeometry(0.01, 0.035, 0.01), [signPostX + 0.13, postTopY - 0.055, signZ]);
  push('woodDark', new THREE.BoxGeometry(0.135, 0.068, 0.022), [signPostX + 0.095, postTopY - 0.092, signZ]);
  push('brass', new THREE.BoxGeometry(0.115, 0.048, 0.026), [signPostX + 0.095, postTopY - 0.092, signZ]);

  // ---------------------------------------------------------------------------
  // 8. Bench, Barrel, Left Side Window with Flowers, Crates & Luggage Cart
  // ---------------------------------------------------------------------------
  const benchX = cx - 0.40;
  const benchZ = frontWallZ + 0.085;
  push('woodMid', new THREE.BoxGeometry(0.26, 0.018, 0.08), [benchX, 0.12, benchZ]);
  push('woodMid', new THREE.BoxGeometry(0.26, 0.062, 0.018), [benchX, 0.168, benchZ - 0.034]);
  for (const bx of [-0.10, 0.10]) {
    push('woodDark', new THREE.BoxGeometry(0.022, 0.06, 0.078), [benchX + bx, 0.09, benchZ]);
    push('woodDark', new THREE.BoxGeometry(0.022, 0.115, 0.02), [benchX + bx, 0.145, benchZ - 0.034]);
  }

  const barrelX = cx + 0.62;
  const barrelZ = frontWallZ + 0.085;
  push('woodMid', new THREE.CylinderGeometry(0.044, 0.044, 0.108, 8), [barrelX, 0.114, barrelZ]);
  push('iron', new THREE.CylinderGeometry(0.046, 0.046, 0.011, 8), [barrelX, 0.092, barrelZ]);
  push('iron', new THREE.CylinderGeometry(0.046, 0.046, 0.011, 8), [barrelX, 0.142, barrelZ]);

  // Left wall window with flower box
  const leftWallX = cx - bodyW / 2 - 0.008;
  push('woodDark', new THREE.BoxGeometry(0.024, 0.14, 0.20), [leftWallX, baseH + 0.16, bodyZ]);
  push('window', new THREE.BoxGeometry(0.028, 0.105, 0.155), [leftWallX - 0.002, baseH + 0.16, bodyZ]);
  push('woodDark', new THREE.BoxGeometry(0.032, 0.11, 0.011), [leftWallX - 0.003, baseH + 0.16, bodyZ]);
  push('woodDark', new THREE.BoxGeometry(0.032, 0.011, 0.16), [leftWallX - 0.003, baseH + 0.16, bodyZ]);
  push('woodMid', new THREE.BoxGeometry(0.052, 0.04, 0.19), [leftWallX - 0.022, baseH + 0.085, bodyZ]);
  push('moss', new THREE.BoxGeometry(0.042, 0.024, 0.165), [leftWallX - 0.022, baseH + 0.11, bodyZ]);
  for (let i = -2; i <= 2; i++) {
    push(
      i % 2 === 0 ? 'flowerPink' : 'flowerGold',
      new THREE.BoxGeometry(0.025, 0.025, 0.025),
      [leftWallX - 0.022, baseH + 0.128, bodyZ + i * 0.032],
    );
  }

  // Stacked wooden crates near the left front corner
  push('woodMid', new THREE.BoxGeometry(0.105, 0.09, 0.105), [-0.21, 0.096, 0.18]);
  push('woodDark', new THREE.BoxGeometry(0.11, 0.016, 0.11), [-0.21, 0.136, 0.18]);
  push('woodLight', new THREE.BoxGeometry(0.08, 0.07, 0.08), [-0.22, 0.172, 0.17], [0, 0.35, 0]);
  push('woodMid', new THREE.BoxGeometry(0.09, 0.078, 0.09), [-0.24, 0.09, 0.05], [0, -0.2, 0]);

  // Luggage hand cart on the left grass
  const cartX = -0.35;
  const cartZ = -0.14;
  push('woodMid', new THREE.BoxGeometry(0.125, 0.022, 0.19), [cartX, 0.062, cartZ]);
  push('woodDark', new THREE.BoxGeometry(0.125, 0.10, 0.016), [cartX, 0.114, cartZ - 0.086]);
  for (const sx of [-0.07, 0.07]) {
    push('iron', new THREE.CylinderGeometry(0.04, 0.04, 0.015, 10), [cartX + sx, 0.04, cartZ + 0.02], [0, 0, Math.PI / 2]);
  }
  push('woodLight', new THREE.BoxGeometry(0.08, 0.015, 0.015), [cartX, 0.16, cartZ - 0.086]);

  // Back & right windows
  for (const wx of [cx - 0.32, cx + 0.28]) {
    push('woodDark', new THREE.BoxGeometry(0.16, 0.125, 0.024), [wx, baseH + 0.155, backWallZ - 0.008]);
    push('window', new THREE.BoxGeometry(0.12, 0.095, 0.028), [wx, baseH + 0.155, backWallZ - 0.01]);
  }
  const rightWallX = cx + bodyW / 2 + 0.008;
  push('woodDark', new THREE.BoxGeometry(0.024, 0.125, 0.16), [rightWallX, baseH + 0.155, bodyZ]);
  push('window', new THREE.BoxGeometry(0.028, 0.095, 0.12), [rightWallX + 0.002, baseH + 0.155, bodyZ]);

  // ---------------------------------------------------------------------------
  // 9. Merge all buckets into draw-call-friendly meshes
  // ---------------------------------------------------------------------------
  for (const key of Object.keys(buckets) as MatKey[]) {
    const geos = buckets[key];
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, MATS[key]);
    const isWindow = key === 'window';
    mesh.castShadow = !isWindow && key !== 'smoke';
    mesh.receiveShadow = !isWindow && key !== 'smoke';
    g.add(mesh);
  }

  return { group: g, windowMat: MATS.window, smokePuffs };
}
