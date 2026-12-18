import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PALETTE = {
  stucco: 0xf6ebd6,
  woodDark: 0x6b4730,
  woodMid: 0x8f6242,
  woodLight: 0xb08057,
  roof: 0xd47a42,
  roofAlt: 0xb86230,
  awningRed: 0xc44b3c,
  awningCream: 0xf7efe0,
  brick: 0xa65b46,
  stone: 0x7d7b78,
  stoneLight: 0x999690,
  bread: 0xe3a854,
  glow: 0xffc864,
  smoke: 0xf7f0e2,
  iron: 0x3b3836,
};

const MATS = {
  stucco: new THREE.MeshStandardMaterial({ color: PALETTE.stucco, roughness: 0.88 }),
  woodDark: new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.88 }),
  woodMid: new THREE.MeshStandardMaterial({ color: PALETTE.woodMid, roughness: 0.85 }),
  woodLight: new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.85 }),
  roof: new THREE.MeshStandardMaterial({ color: PALETTE.roof, roughness: 0.78 }),
  roofAlt: new THREE.MeshStandardMaterial({ color: PALETTE.roofAlt, roughness: 0.8 }),
  awningRed: new THREE.MeshStandardMaterial({ color: PALETTE.awningRed, roughness: 0.8 }),
  awningCream: new THREE.MeshStandardMaterial({ color: PALETTE.awningCream, roughness: 0.82 }),
  brick: new THREE.MeshStandardMaterial({ color: PALETTE.brick, roughness: 0.9 }),
  stone: new THREE.MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.92 }),
  stoneLight: new THREE.MeshStandardMaterial({ color: PALETTE.stoneLight, roughness: 0.9 }),
  bread: new THREE.MeshStandardMaterial({ color: PALETTE.bread, roughness: 0.72 }),
  iron: new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.8 }),
  smoke: new THREE.MeshStandardMaterial({ color: PALETTE.smoke, roughness: 0.95, flatShading: true }),
  window: new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  }),
};

const SMOKE_GEO = new THREE.IcosahedronGeometry(0.046, 0);

type MatKey = keyof typeof MATS;

export interface BakeryResult {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  smokePuffs: THREE.Mesh[];
}

export function createCozyBakery(): BakeryResult {
  const g = new THREE.Group();
  const buckets: Record<MatKey, THREE.BufferGeometry[]> = {
    stucco: [],
    woodDark: [],
    woodMid: [],
    woodLight: [],
    roof: [],
    roofAlt: [],
    awningRed: [],
    awningCream: [],
    brick: [],
    stone: [],
    stoneLight: [],
    bread: [],
    iron: [],
    smoke: [],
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

  // 1. Low stone plinth sitting directly on the terrain (no wide platform floor)
  push('stone', new THREE.BoxGeometry(0.64, 0.04, 0.48), [0.02, 0.02, -0.06]);

  // 2. Main bakery shop body + gabled roof prism
  push('stucco', new THREE.BoxGeometry(0.62, 0.34, 0.46), [0.02, 0.21, -0.06]);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-0.23, 0);
  gableShape.lineTo(0.23, 0);
  gableShape.lineTo(0, 0.19);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.62, bevelEnabled: false });
  push('stucco', gableGeo, [-0.29, 0.38, -0.06], [0, Math.PI / 2, 0]);

  // Half-timbering wood framing
  for (const sx of [-0.29, 0.33]) {
    push('woodDark', new THREE.BoxGeometry(0.025, 0.34, 0.025), [sx, 0.21, 0.165]);
    push('woodDark', new THREE.BoxGeometry(0.025, 0.34, 0.025), [sx, 0.21, -0.285]);
    push('woodDark', new THREE.BoxGeometry(0.025, 0.025, 0.46), [sx, 0.38, -0.06]);
    push('woodDark', new THREE.BoxGeometry(0.025, 0.18, 0.025), [sx, 0.47, -0.06]);
  }

  // 3. Warm caramel pitched roof (gentler pitch to differentiate silhouette from cottage)
  const slopeAngle = Math.atan2(0.19, 0.23);
  push('roof', new THREE.BoxGeometry(0.7, 0.035, 0.34), [0.02, 0.475, -0.19], [-slopeAngle, 0, 0]);
  push('roof', new THREE.BoxGeometry(0.7, 0.035, 0.34), [0.02, 0.475, 0.07], [slopeAngle, 0, 0]);
  push('woodDark', new THREE.BoxGeometry(0.71, 0.035, 0.045), [0.02, 0.575, -0.06]);

  // 4. Exterior Brick Bake-Oven Dome + Brick Chimney on the left (-X)
  push('stone', new THREE.BoxGeometry(0.18, 0.12, 0.2), [-0.34, 0.06, -0.06]);
  push('brick', new THREE.SphereGeometry(0.1, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), [-0.34, 0.12, -0.06]);
  push('brick', new THREE.BoxGeometry(0.1, 0.42, 0.1), [-0.32, 0.36, -0.06]);
  push('stoneLight', new THREE.BoxGeometry(0.13, 0.03, 0.13), [-0.32, 0.58, -0.06]);

  // 5. Striped Red & Cream Awning over display window
  const stripeCount = 6;
  const stripeWidth = 0.3 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -0.26 + (i + 0.5) * stripeWidth;
    push(
      i % 2 === 0 ? 'awningRed' : 'awningCream',
      new THREE.BoxGeometry(stripeWidth, 0.025, 0.17),
      [sx, 0.32, 0.23],
      [0.36, 0, 0],
    );
  }

  // 6. Illuminated Bakery Display Window + Bread Loaves inside + 2 Bread Baskets
  push('woodDark', new THREE.BoxGeometry(0.28, 0.2, 0.025), [-0.12, 0.16, 0.175]);
  push('window', new THREE.BoxGeometry(0.24, 0.16, 0.028), [-0.12, 0.16, 0.177]);
  for (const bx of [-0.18, -0.12, -0.06]) {
    push('bread', new THREE.SphereGeometry(0.022, 6, 5), [bx, 0.14, 0.195]);
  }

  for (const [kx, kz] of [
    [-0.2, 0.26],
    [-0.05, 0.26],
  ] as [number, number][]) {
    push('woodLight', new THREE.BoxGeometry(0.095, 0.065, 0.075), [kx, 0.035, kz]);
    push('bread', new THREE.CylinderGeometry(0.014, 0.014, 0.065, 6), [kx - 0.018, 0.078, kz], [0.25, 0, 0.2]);
    push('bread', new THREE.CylinderGeometry(0.014, 0.014, 0.07, 6), [kx + 0.015, 0.08, kz], [-0.2, 0, -0.18]);
  }

  // 7. Front Door, Lantern, Step & Chalkboard Menu Sign
  push('woodMid', new THREE.BoxGeometry(0.11, 0.21, 0.025), [0.15, 0.135, 0.175]);
  push('stoneLight', new THREE.BoxGeometry(0.15, 0.025, 0.08), [0.15, 0.012, 0.22]);
  push('window', new THREE.BoxGeometry(0.034, 0.045, 0.034), [0.25, 0.22, 0.19]);
  push('iron', new THREE.BoxGeometry(0.05, 0.08, 0.015), [0.27, 0.05, 0.24], [-0.2, 0, 0]);

  // 8. Hanging Pretzel Sign on right side (+X)
  push('iron', new THREE.BoxGeometry(0.13, 0.018, 0.018), [0.37, 0.31, 0.08]);
  push('bread', new THREE.TorusGeometry(0.045, 0.014, 6, 12), [0.4, 0.245, 0.08], [0, Math.PI / 2, 0]);

  // Merge each material bucket
  const shadowCasters = new Set<MatKey>([
    'stucco',
    'roof',
    'roofAlt',
    'awningRed',
    'awningCream',
    'woodDark',
    'woodMid',
    'brick',
    'stone',
  ]);
  for (const key of Object.keys(buckets) as MatKey[]) {
    const geos = buckets[key];
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, MATS[key]);
    mesh.castShadow = shadowCasters.has(key);
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  // Lightweight animated oven chimney smoke puffs
  const smokePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(SMOKE_GEO, MATS.smoke);
    puff.position.set(-0.32, 0.62, -0.06);
    puff.castShadow = false;
    g.add(puff);
    smokePuffs.push(puff);
  }

  return { group: g, windowMat: MATS.window, smokePuffs };
}
