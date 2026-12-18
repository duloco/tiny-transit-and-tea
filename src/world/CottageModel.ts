import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PALETTE = {
  stucco: 0xf0e4ce,
  woodDark: 0x6b4730,
  woodMid: 0x8f6242,
  woodLight: 0xb08057,
  roof: 0xc25d42,
  roofAlt: 0xb04d35,
  stone: 0x7d7b78,
  stoneLight: 0x999690,
  moss: 0x76994b,
  glow: 0xffc864,
  smoke: 0xf7f0e2,
  flowerPink: 0xe67c8e,
  flowerGold: 0xebb84d,
};

// Shared materials across all cottage instances
const MATS = {
  stucco: new THREE.MeshStandardMaterial({ color: PALETTE.stucco, roughness: 0.88 }),
  woodDark: new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.88 }),
  woodMid: new THREE.MeshStandardMaterial({ color: PALETTE.woodMid, roughness: 0.85 }),
  woodLight: new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.85 }),
  roof: new THREE.MeshStandardMaterial({ color: PALETTE.roof, roughness: 0.78 }),
  roofAlt: new THREE.MeshStandardMaterial({ color: PALETTE.roofAlt, roughness: 0.8 }),
  stone: new THREE.MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.92 }),
  stoneLight: new THREE.MeshStandardMaterial({ color: PALETTE.stoneLight, roughness: 0.9 }),
  moss: new THREE.MeshStandardMaterial({ color: PALETTE.moss, roughness: 0.9 }),
  smoke: new THREE.MeshStandardMaterial({ color: PALETTE.smoke, roughness: 0.95, flatShading: true }),
  flowerPink: new THREE.MeshStandardMaterial({ color: PALETTE.flowerPink, roughness: 0.8 }),
  flowerGold: new THREE.MeshStandardMaterial({ color: PALETTE.flowerGold, roughness: 0.8 }),
  window: new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  }),
};

const SMOKE_GEO = new THREE.IcosahedronGeometry(0.046, 0);

type MatKey = keyof typeof MATS;

export interface CottageResult {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  smokePuffs: THREE.Mesh[];
}

export function createCozyCottage(): CottageResult {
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
    moss: [],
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

  // 1. Stone foundation, porch deck, steps & pavers
  push('stone', new THREE.BoxGeometry(0.64, 0.055, 0.48), [0, 0.027, -0.06]);
  push('woodMid', new THREE.BoxGeometry(0.62, 0.045, 0.18), [0, 0.022, 0.26]);
  push('woodLight', new THREE.BoxGeometry(0.22, 0.028, 0.07), [0.11, 0.014, 0.37]);

  const paverOffsets: [number, number, number, number][] = [
    [0.08, 0.44, 0.09, 0.06],
    [0.16, 0.45, 0.08, 0.05],
    [0.11, 0.5, 0.1, 0.05],
  ];
  for (const [px, pz, pw, pd] of paverOffsets) {
    push('stoneLight', new THREE.BoxGeometry(pw, 0.012, pd), [px, 0.006, pz]);
  }

  // 2. Main stucco body + gabled side triangles
  push('stucco', new THREE.BoxGeometry(0.6, 0.32, 0.44), [0, 0.215, -0.06]);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-0.22, 0);
  gableShape.lineTo(0.22, 0);
  gableShape.lineTo(0, 0.22);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.6, bevelEnabled: false });
  push('stucco', gableGeo, [-0.3, 0.375, -0.06], [0, Math.PI / 2, 0]);

  // Half-timbering wood framing (enxaimel)
  for (const sx of [-0.3, 0.3]) {
    push('woodDark', new THREE.BoxGeometry(0.025, 0.32, 0.025), [sx, 0.215, 0.155]);
    push('woodDark', new THREE.BoxGeometry(0.025, 0.32, 0.025), [sx, 0.215, -0.275]);
    push('woodDark', new THREE.BoxGeometry(0.025, 0.025, 0.44), [sx, 0.375, -0.06]);
    push('woodDark', new THREE.BoxGeometry(0.025, 0.2, 0.025), [sx, 0.475, -0.06]);
    for (const dir of [-1, 1]) {
      push(
        'woodDark',
        new THREE.BoxGeometry(0.02, 0.15, 0.02),
        [sx, 0.44, -0.06 + dir * 0.075],
        [dir * 0.65, 0, 0],
      );
    }
  }

  // 3. Pitched terracotta roof + porch eave + ridge + moss
  const slopeAngle = Math.PI / 4;
  push('roof', new THREE.BoxGeometry(0.68, 0.035, 0.35), [0, 0.485, -0.185], [-slopeAngle, 0, 0]);
  push('roof', new THREE.BoxGeometry(0.68, 0.035, 0.35), [0, 0.485, 0.065], [slopeAngle, 0, 0]);
  push('roofAlt', new THREE.BoxGeometry(0.68, 0.03, 0.22), [0, 0.345, 0.26], [0.32, 0, 0]);
  push('woodDark', new THREE.BoxGeometry(0.69, 0.035, 0.045), [0, 0.605, -0.06]);

  push('moss', new THREE.BoxGeometry(0.14, 0.025, 0.1), [-0.18, 0.54, 0.02], [slopeAngle, 0, 0]);
  push('moss', new THREE.BoxGeometry(0.12, 0.025, 0.09), [0.2, 0.43, 0.13], [slopeAngle, 0, 0]);

  // 4. Dormer window (água-furtada)
  push('stucco', new THREE.BoxGeometry(0.15, 0.12, 0.14), [-0.12, 0.47, 0.08]);
  push('roofAlt', new THREE.ConeGeometry(0.125, 0.08, 4), [-0.12, 0.565, 0.08], [0, Math.PI / 4, 0]);
  push('window', new THREE.BoxGeometry(0.08, 0.065, 0.02), [-0.12, 0.48, 0.152]);
  push('woodDark', new THREE.BoxGeometry(0.1, 0.024, 0.03), [-0.12, 0.43, 0.16]);

  // 5. Stone Chimney (smoke puffs are animated separately without castShadow)
  push('stone', new THREE.BoxGeometry(0.11, 0.28, 0.11), [0.17, 0.59, -0.09]);
  push('stoneLight', new THREE.BoxGeometry(0.14, 0.03, 0.14), [0.17, 0.735, -0.09]);

  // 6. Front Porch posts, railing, door, lantern & windows
  for (const px of [-0.28, 0.0, 0.28]) {
    push('woodDark', new THREE.BoxGeometry(0.032, 0.28, 0.032), [px, 0.18, 0.33]);
  }
  push('woodMid', new THREE.BoxGeometry(0.28, 0.024, 0.024), [-0.14, 0.13, 0.33]);
  for (let rx = -0.24; rx <= -0.04; rx += 0.05) {
    push('woodLight', new THREE.BoxGeometry(0.014, 0.09, 0.014), [rx, 0.085, 0.33]);
  }

  push('woodMid', new THREE.BoxGeometry(0.11, 0.2, 0.025), [0.11, 0.145, 0.165]);
  push('window', new THREE.BoxGeometry(0.036, 0.045, 0.036), [0.21, 0.22, 0.18]);

  // Front window + left window with flower boxes
  pushWindow(push, -0.14, 0.19, 0.165, 0);
  pushWindow(push, -0.305, 0.19, -0.06, Math.PI / 2);

  // 7. Side firewood, barrel & potted plant
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3 - row; col++) {
      push(
        'woodMid',
        new THREE.CylinderGeometry(0.02, 0.02, 0.11, 6),
        [-0.36, 0.02 + row * 0.034, -0.18 + col * 0.04 + row * 0.02],
        [0, 0, Math.PI / 2],
      );
    }
  }
  push('woodMid', new THREE.CylinderGeometry(0.042, 0.038, 0.095, 8), [-0.35, 0.048, 0.06]);
  push('roof', new THREE.CylinderGeometry(0.032, 0.024, 0.045, 7), [0.24, 0.065, 0.29]);
  push('moss', new THREE.DodecahedronGeometry(0.042, 0), [0.24, 0.105, 0.29]);

  // Merge each material bucket into 1 draw call
  const shadowCasters = new Set<MatKey>(['stucco', 'roof', 'roofAlt', 'woodDark', 'woodMid', 'stone']);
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

  const smokePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(SMOKE_GEO, MATS.smoke);
    puff.position.set(0.17, 0.76, -0.09);
    puff.castShadow = false;
    g.add(puff);
    smokePuffs.push(puff);
  }

  return { group: g, windowMat: MATS.window, smokePuffs };
}

function pushWindow(
  push: (
    key: MatKey,
    geo: THREE.BufferGeometry,
    pos?: [number, number, number],
    rot?: [number, number, number],
  ) => void,
  x: number,
  y: number,
  z: number,
  rotY: number,
): void {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const place = (lx: number, ly: number, lz: number): [number, number, number] => [
    x + lx * cos + lz * sin,
    y + ly,
    z - lx * sin + lz * cos,
  ];
  const rot: [number, number, number] = [0, rotY, 0];

  push('woodDark', new THREE.BoxGeometry(0.13, 0.11, 0.02), place(0, 0, 0), rot);
  push('window', new THREE.BoxGeometry(0.095, 0.08, 0.024), place(0, 0, 0), rot);
  push('woodDark', new THREE.BoxGeometry(0.12, 0.028, 0.04), place(0, -0.065, 0.02), rot);
  push('moss', new THREE.BoxGeometry(0.1, 0.022, 0.032), place(0, -0.045, 0.02), rot);
  push('flowerPink', new THREE.SphereGeometry(0.014, 5, 5), place(-0.025, -0.032, 0.025));
  push('flowerGold', new THREE.SphereGeometry(0.014, 5, 5), place(0.025, -0.032, 0.025));
}
