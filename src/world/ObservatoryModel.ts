import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PALETTE = {
  stucco: 0xf2e8d5,
  stone: 0x7d7b78,
  stoneLight: 0x9b9790,
  woodDark: 0x6b4730,
  woodMid: 0x8f6242,
  woodLight: 0xb08057,
  dome: 0xc96547,
  domeRib: 0xd9a14a,
  brass: 0xd4a44a,
  brassDark: 0x9e752e,
  moss: 0x7c9a58,
  foliage: 0x5c8a47,
  globe: 0x588ca3,
  lens: 0xaadcf0,
  parchment: 0xf7eed7,
  iron: 0x3b3836,
  glow: 0xffd27a,
};

const MATS = {
  stucco: new THREE.MeshStandardMaterial({ color: PALETTE.stucco, roughness: 0.88 }),
  stone: new THREE.MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.92 }),
  stoneLight: new THREE.MeshStandardMaterial({ color: PALETTE.stoneLight, roughness: 0.9 }),
  woodDark: new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.88 }),
  woodMid: new THREE.MeshStandardMaterial({ color: PALETTE.woodMid, roughness: 0.85 }),
  woodLight: new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.84 }),
  dome: new THREE.MeshStandardMaterial({ color: PALETTE.dome, roughness: 0.76, flatShading: true }),
  domeRib: new THREE.MeshStandardMaterial({ color: PALETTE.domeRib, roughness: 0.6 }),
  brass: new THREE.MeshStandardMaterial({ color: PALETTE.brass, roughness: 0.38, metalness: 0.5 }),
  brassDark: new THREE.MeshStandardMaterial({ color: PALETTE.brassDark, roughness: 0.45, metalness: 0.45 }),
  moss: new THREE.MeshStandardMaterial({ color: PALETTE.moss, roughness: 0.92 }),
  foliage: new THREE.MeshStandardMaterial({ color: PALETTE.foliage, roughness: 0.88 }),
  globe: new THREE.MeshStandardMaterial({ color: PALETTE.globe, roughness: 0.45 }),
  lens: new THREE.MeshStandardMaterial({ color: PALETTE.lens, roughness: 0.15, metalness: 0.2 }),
  parchment: new THREE.MeshStandardMaterial({ color: PALETTE.parchment, roughness: 0.85 }),
  iron: new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.75 }),
  window: new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  }),
};

type MatKey = keyof typeof MATS;

export interface ObservatoryResult {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
}

export function createCozyObservatory(): ObservatoryResult {
  const g = new THREE.Group();
  const buckets: Record<MatKey, THREE.BufferGeometry[]> = {
    stucco: [],
    stone: [],
    stoneLight: [],
    woodDark: [],
    woodMid: [],
    woodLight: [],
    dome: [],
    domeRib: [],
    brass: [],
    brassDark: [],
    moss: [],
    foliage: [],
    globe: [],
    lens: [],
    parchment: [],
    iron: [],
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

  // Tower center slightly offset so staircase & bench fit cleanly inside 1 tile
  const cx = -0.02;
  const cz = -0.02;

  // 1. Stone Foundation & Lower Stone Tower (y = 0 to 0.48)
  push('stone', new THREE.CylinderGeometry(0.27, 0.29, 0.08, 8), [cx, 0.04, cz], [0, Math.PI / 8, 0]);
  push('stucco', new THREE.CylinderGeometry(0.23, 0.255, 0.40, 8), [cx, 0.28, cz], [0, Math.PI / 8, 0]);
  // Decorative stone quoins / blocks around lower base
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    push(
      'stoneLight',
      new THREE.BoxGeometry(0.08, 0.05, 0.04),
      [cx + Math.sin(a) * 0.245, 0.14 + (i % 2) * 0.07, cz + Math.cos(a) * 0.245],
      [0, a, 0],
    );
  }

  // Front Door (+Z) with stone step, lantern & ivy
  push('woodMid', new THREE.BoxGeometry(0.11, 0.22, 0.03), [cx, 0.15, cz + 0.235]);
  push('woodDark', new THREE.BoxGeometry(0.13, 0.235, 0.02), [cx, 0.155, cz + 0.23]);
  push('iron', new THREE.SphereGeometry(0.008, 5, 5), [cx + 0.035, 0.14, cz + 0.252]);
  push('stoneLight', new THREE.BoxGeometry(0.15, 0.035, 0.09), [cx, 0.0175, cz + 0.29]);
  // Lantern by door
  push('iron', new THREE.BoxGeometry(0.012, 0.012, 0.03), [cx + 0.085, 0.25, cz + 0.245]);
  push('window', new THREE.BoxGeometry(0.024, 0.034, 0.024), [cx + 0.085, 0.225, cz + 0.255]);
  push('iron', new THREE.ConeGeometry(0.02, 0.018, 4), [cx + 0.085, 0.25, cz + 0.255], [0, Math.PI / 4, 0]);

  // Ground-level bench (-X, +Z) & potted plant
  push('woodMid', new THREE.BoxGeometry(0.13, 0.018, 0.05), [cx - 0.22, 0.055, cz + 0.26], [0, 0.35, 0]);
  push('woodDark', new THREE.BoxGeometry(0.13, 0.045, 0.015), [cx - 0.23, 0.085, cz + 0.24], [0, 0.35, 0]);
  push('woodDark', new THREE.BoxGeometry(0.016, 0.055, 0.04), [cx - 0.26, 0.0275, cz + 0.275], [0, 0.35, 0]);
  push('woodDark', new THREE.BoxGeometry(0.016, 0.055, 0.04), [cx - 0.18, 0.0275, cz + 0.245], [0, 0.35, 0]);
  push('dome', new THREE.CylinderGeometry(0.022, 0.016, 0.032, 7), [cx - 0.13, 0.016, cz + 0.30]);
  push('foliage', new THREE.DodecahedronGeometry(0.028, 0), [cx - 0.13, 0.048, cz + 0.30]);

  // 2. Wraparound Wooden Observation Balcony (y = 0.48, radius ~0.35)
  const balY = 0.48;
  const balR = 0.355;
  push('woodMid', new THREE.CylinderGeometry(balR, balR, 0.03, 8), [cx, balY, cz], [0, Math.PI / 8, 0]);
  push('woodDark', new THREE.CylinderGeometry(balR + 0.012, balR + 0.012, 0.016, 8), [cx, balY - 0.012, cz], [0, Math.PI / 8, 0]);

  // 8 Support posts from ground to balcony + railing posts & rails
  const stairSectorIdx = 1; // +X face (between 67.5° and 112.5°) open for exterior staircase
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = cx + Math.sin(a) * (balR - 0.025);
    const pz = cz + Math.cos(a) * (balR - 0.025);
    // Support pillar under balcony
    push('woodDark', new THREE.BoxGeometry(0.028, balY, 0.028), [px, balY / 2, pz]);
    // Railing post above balcony
    push('woodDark', new THREE.BoxGeometry(0.022, 0.13, 0.022), [px, balY + 0.08, pz]);

    // Railing segment to next post (skip staircase entrance)
    if (i !== stairSectorIdx) {
      const aNext = ((i + 1) / 8) * Math.PI * 2 + Math.PI / 8;
      const nx = cx + Math.sin(aNext) * (balR - 0.025);
      const nz = cz + Math.cos(aNext) * (balR - 0.025);
      const mx = (px + nx) / 2;
      const mz = (pz + nz) / 2;
      const segLen = Math.hypot(nx - px, nz - pz);
      const segYaw = Math.atan2(nx - px, nz - pz);
      push('woodLight', new THREE.BoxGeometry(0.02, 0.018, segLen), [mx, balY + 0.14, mz], [0, segYaw, 0]);
      push('woodMid', new THREE.BoxGeometry(0.014, 0.014, segLen), [mx, balY + 0.075, mz], [0, segYaw, 0]);
    }
  }

  // Exterior Wooden Staircase on +X side aligned with sector 1 opening (z in [cz - 0.126, cz + 0.126])
  const stairX = cx + 0.355;
  const stairZBot = cz + 0.26;
  const stairZTop = cz - 0.02;
  const stairYBot = 0.03;
  const stairYTop = balY - 0.02;
  for (let s = 0; s < 6; s++) {
    const t = s / 5;
    const sy = stairYBot + t * (stairYTop - stairYBot);
    const sz = stairZBot + t * (stairZTop - stairZBot);
    push('woodLight', new THREE.BoxGeometry(0.11, 0.022, 0.068), [stairX, sy, sz]);
  }
  // Staircase stringers & outer handrail
  const stairDz = stairZBot - stairZTop;
  const stairDy = stairYTop - stairYBot;
  const stairLen = Math.hypot(stairDz, stairDy);
  const stairPitch = Math.atan2(stairDy, stairDz);
  const stairMidZ = (stairZBot + stairZTop) / 2;
  const stairMidY = (stairYBot + stairYTop) / 2;
  push('woodDark', new THREE.BoxGeometry(0.018, 0.025, stairLen), [stairX + 0.052, stairMidY - 0.01, stairMidZ], [stairPitch, 0, 0]);
  push('woodDark', new THREE.BoxGeometry(0.018, 0.025, stairLen), [stairX - 0.048, stairMidY - 0.01, stairMidZ], [stairPitch, 0, 0]);
  push('woodDark', new THREE.BoxGeometry(0.018, 0.018, stairLen), [stairX + 0.052, stairMidY + 0.115, stairMidZ], [stairPitch, 0, 0]);
  push('woodDark', new THREE.BoxGeometry(0.02, 0.13, 0.02), [stairX + 0.052, stairYBot + 0.055, stairZBot]);
  push('woodDark', new THREE.BoxGeometry(0.02, 0.13, 0.02), [stairX + 0.052, stairYTop + 0.055, stairZTop]);

  // Balcony Details: Star-Chart Desk & Celestial Globe (+X, +Z)
  const deskX = cx + 0.16;
  const deskZ = cz + 0.25;
  push('woodLight', new THREE.BoxGeometry(0.12, 0.016, 0.065), [deskX, balY + 0.10, deskZ], [0, -0.55, 0]);
  push('woodDark', new THREE.BoxGeometry(0.016, 0.09, 0.05), [deskX - 0.04, balY + 0.05, deskZ + 0.025], [0, -0.55, 0]);
  push('woodDark', new THREE.BoxGeometry(0.016, 0.09, 0.05), [deskX + 0.04, balY + 0.05, deskZ - 0.025], [0, -0.55, 0]);
  push('parchment', new THREE.BoxGeometry(0.055, 0.008, 0.04), [deskX - 0.01, balY + 0.112, deskZ], [0, -0.55, 0]);
  push('globe', new THREE.SphereGeometry(0.022, 8, 7), [deskX + 0.035, balY + 0.135, deskZ - 0.02]);
  push('brassDark', new THREE.CylinderGeometry(0.01, 0.014, 0.018, 6), [deskX + 0.035, balY + 0.115, deskZ - 0.02]);

  // Balcony Details: Armillary Sphere / Small Tripod Telescope (-X, +Z)
  const armX = cx - 0.24;
  const armZ = cz + 0.18;
  push('woodDark', new THREE.CylinderGeometry(0.008, 0.024, 0.09, 6), [armX, balY + 0.06, armZ]);
  push('brass', new THREE.TorusGeometry(0.032, 0.006, 6, 12), [armX, balY + 0.135, armZ], [0.4, 0.5, 0]);
  push('brass', new THREE.TorusGeometry(0.024, 0.005, 6, 12), [armX, balY + 0.135, armZ], [-0.5, -0.3, 0]);
  push('brassDark', new THREE.SphereGeometry(0.01, 6, 5), [armX, balY + 0.135, armZ]);

  // 3. Upper Half-Timbered Drum (y = 0.49 to 0.84)
  push('stucco', new THREE.CylinderGeometry(0.215, 0.22, 0.34, 8), [cx, 0.665, cz], [0, Math.PI / 8, 0]);
  // Timber cornice & vertical beams on upper drum
  push('woodDark', new THREE.CylinderGeometry(0.245, 0.235, 0.032, 8), [cx, 0.845, cz], [0, Math.PI / 8, 0]);
  push('woodMid', new THREE.CylinderGeometry(0.228, 0.228, 0.02, 8), [cx, 0.825, cz], [0, Math.PI / 8, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    push(
      'woodDark',
      new THREE.BoxGeometry(0.02, 0.34, 0.02),
      [cx + Math.sin(a) * 0.21, 0.665, cz + Math.cos(a) * 0.21],
      [0, a, 0],
    );
  }
  // Glowing windows on upper drum
  for (const wa of [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2]) {
    const wx = cx + Math.sin(wa) * 0.205;
    const wz = cz + Math.cos(wa) * 0.205;
    push('woodDark', new THREE.BoxGeometry(0.085, 0.125, 0.024), [wx, 0.67, wz], [0, wa, 0]);
    push('window', new THREE.BoxGeometry(0.062, 0.098, 0.028), [wx, 0.67, wz], [0, wa, 0]);
  }

  // 4. Segmented Terracotta Dome (y = 0.86 to 1.14) & Large Brass Telescope
  push(
    'dome',
    new THREE.SphereGeometry(0.225, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52),
    [cx, 0.855, cz],
  );
  // Brass/gold ribs on dome
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    push(
      'domeRib',
      new THREE.TorusGeometry(0.227, 0.011, 5, 12, Math.PI),
      [cx, 0.855, cz],
      [0, a, 0],
    );
  }
  // Dome aperture arch / shutter frame facing +Z
  push('domeRib', new THREE.BoxGeometry(0.11, 0.18, 0.06), [cx, 0.99, cz + 0.14], [-0.45, 0, 0]);
  push('iron', new THREE.BoxGeometry(0.075, 0.15, 0.065), [cx, 0.99, cz + 0.145], [-0.45, 0, 0]);

  // Large Brass Telescope emerging from dome slit (+Z, tilted up 38 deg)
  const scopeRot: [number, number, number] = [Math.PI / 2 - 0.66, 0, 0];
  push('brassDark', new THREE.CylinderGeometry(0.036, 0.032, 0.16, 10), [cx, 1.00, cz + 0.15], scopeRot);
  push('brass', new THREE.CylinderGeometry(0.044, 0.038, 0.14, 10), [cx, 1.075, cz + 0.245], scopeRot);
  push('brassDark', new THREE.CylinderGeometry(0.05, 0.05, 0.025, 10), [cx, 1.12, cz + 0.305], scopeRot);
  push('lens', new THREE.CylinderGeometry(0.038, 0.038, 0.012, 10), [cx, 1.128, cz + 0.315], scopeRot);

  // Moss patches on dome & climbing ivy on tower
  push('moss', new THREE.DodecahedronGeometry(0.035, 0), [cx - 0.14, 0.98, cz + 0.11]);
  push('moss', new THREE.DodecahedronGeometry(0.028, 0), [cx + 0.15, 0.95, cz - 0.09]);
  push('foliage', new THREE.DodecahedronGeometry(0.028, 0), [cx - 0.11, 0.25, cz + 0.22]);
  push('foliage', new THREE.DodecahedronGeometry(0.024, 0), [cx - 0.13, 0.34, cz + 0.21]);
  push('foliage', new THREE.DodecahedronGeometry(0.026, 0), [cx + 0.09, 0.38, cz + 0.21]);

  // Merge all static geometry per material
  const keys = Object.keys(buckets) as MatKey[];
  for (const key of keys) {
    const list = buckets[key];
    if (list.length === 0) continue;
    const merged = mergeGeometries(list, false);
    for (const item of list) item.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, MATS[key]);
    mesh.castShadow = key !== 'window';
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  return { group: g, windowMat: MATS.window };
}
