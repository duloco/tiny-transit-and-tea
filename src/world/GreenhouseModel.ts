import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PALETTE = {
  brick: 0xa65b46,
  wood: 0x7d5638,
  woodLight: 0xa67c52,
  glass: 0xd4efe8,
  foliage: 0x5c8a47,
  foliageLight: 0x7da356,
  terracotta: 0xc26b4a,
  flowerPink: 0xe38896,
  flowerYellow: 0xe8c45a,
  stone: 0x8a8782,
  iron: 0x454548,
  glow: 0xffd27a,
};

const MATS = {
  brick: new THREE.MeshStandardMaterial({ color: PALETTE.brick, roughness: 0.9 }),
  wood: new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.86 }),
  woodLight: new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.84 }),
  glass: new THREE.MeshStandardMaterial({
    color: PALETTE.glass,
    roughness: 0.15,
    metalness: 0.08,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  foliage: new THREE.MeshStandardMaterial({ color: PALETTE.foliage, roughness: 0.88 }),
  foliageLight: new THREE.MeshStandardMaterial({ color: PALETTE.foliageLight, roughness: 0.88 }),
  terracotta: new THREE.MeshStandardMaterial({ color: PALETTE.terracotta, roughness: 0.82 }),
  flowerPink: new THREE.MeshStandardMaterial({ color: PALETTE.flowerPink, roughness: 0.78 }),
  flowerYellow: new THREE.MeshStandardMaterial({ color: PALETTE.flowerYellow, roughness: 0.78 }),
  stone: new THREE.MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.92 }),
  iron: new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.65, metalness: 0.35 }),
  window: new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  }),
};

type MatKey = keyof typeof MATS;

export interface GreenhouseResult {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
}

export function createCozyGreenhouse(): GreenhouseResult {
  const g = new THREE.Group();
  const buckets: Record<MatKey, THREE.BufferGeometry[]> = {
    brick: [],
    wood: [],
    woodLight: [],
    glass: [],
    foliage: [],
    foliageLight: [],
    terracotta: [],
    flowerPink: [],
    flowerYellow: [],
    stone: [],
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

  // Footprint centered slightly back (-X, -Z) to leave room for potting bench (+Z) & door step (+X)
  const cx = -0.02;
  const cz = -0.05;
  const lenX = 0.60;
  const widZ = 0.44;
  const xMin = cx - lenX / 2; // -0.32
  const xMax = cx + lenX / 2; // 0.28
  const zMin = cz - widZ / 2; // -0.27
  const zMax = cz + widZ / 2; // 0.17

  // 1. Low Brick Base Wall & Interior Floor
  push('stone', new THREE.BoxGeometry(lenX - 0.02, 0.025, widZ - 0.02), [cx, 0.0125, cz]);
  push('brick', new THREE.BoxGeometry(lenX, 0.10, 0.03), [cx, 0.05, zMax - 0.015]);
  push('brick', new THREE.BoxGeometry(lenX, 0.10, 0.03), [cx, 0.05, zMin + 0.015]);
  push('brick', new THREE.BoxGeometry(0.03, 0.10, widZ), [xMin + 0.015, 0.05, cz]);
  // Right wall (+X) has doorway gap in middle
  push('brick', new THREE.BoxGeometry(0.03, 0.10, 0.15), [xMax - 0.015, 0.05, cz - 0.145]);
  push('brick', new THREE.BoxGeometry(0.03, 0.10, 0.15), [xMax - 0.015, 0.05, cz + 0.145]);

  // 2. Wooden Framing (posts, top plates, mullions, gable rafters)
  const wallTop = 0.34;
  const ridgeY = 0.54;
  // Corner posts + intermediate posts along X
  for (const px of [xMin + 0.015, cx - 0.10, cx + 0.10, xMax - 0.015]) {
    push('wood', new THREE.BoxGeometry(0.024, 0.24, 0.024), [px, 0.22, zMax - 0.015]);
    push('wood', new THREE.BoxGeometry(0.024, 0.24, 0.024), [px, 0.22, zMin + 0.015]);
  }
  // Horizontal top & mid rails on long walls
  for (const pz of [zMax - 0.015, zMin + 0.015]) {
    push('wood', new THREE.BoxGeometry(lenX, 0.024, 0.026), [cx, wallTop, pz]);
    push('wood', new THREE.BoxGeometry(lenX, 0.016, 0.022), [cx, 0.22, pz]);
  }
  // Gable end frames (xMin & xMax)
  const slopeLen = Math.hypot(widZ / 2 + 0.02, ridgeY - wallTop);
  const slopeAngle = Math.atan2(ridgeY - wallTop, widZ / 2);
  for (const px of [xMin + 0.015, xMax - 0.015]) {
    push('wood', new THREE.BoxGeometry(0.024, 0.018, widZ), [px, wallTop, cz]);
    push('wood', new THREE.BoxGeometry(0.026, 0.022, slopeLen), [px, (wallTop + ridgeY) / 2, cz - widZ / 4], [-slopeAngle, 0, 0]);
    push('wood', new THREE.BoxGeometry(0.026, 0.022, slopeLen), [px, (wallTop + ridgeY) / 2, cz + widZ / 4], [slopeAngle, 0, 0]);
  }
  // Left gable vertical mullions
  push('wood', new THREE.BoxGeometry(0.02, 0.34, 0.02), [xMin + 0.015, 0.27, cz - 0.075]);
  push('wood', new THREE.BoxGeometry(0.02, 0.34, 0.02), [xMin + 0.015, 0.27, cz + 0.075]);

  // Ridge beam & roof rafters
  push('wood', new THREE.BoxGeometry(lenX + 0.03, 0.028, 0.028), [cx, ridgeY, cz]);
  for (const rx of [cx - 0.10, cx + 0.10]) {
    push('wood', new THREE.BoxGeometry(0.02, 0.02, slopeLen), [rx, (wallTop + ridgeY) / 2, cz - widZ / 4], [-slopeAngle, 0, 0]);
    push('wood', new THREE.BoxGeometry(0.02, 0.02, slopeLen), [rx, (wallTop + ridgeY) / 2, cz + widZ / 4], [slopeAngle, 0, 0]);
  }

  // 3. Entrance Door & Lantern on +X gable end
  push('wood', new THREE.BoxGeometry(0.024, 0.26, 0.13), [xMax - 0.015, 0.15, cz]);
  push('woodLight', new THREE.BoxGeometry(0.028, 0.23, 0.10), [xMax - 0.015, 0.135, cz]);
  push('iron', new THREE.SphereGeometry(0.008, 5, 5), [xMax + 0.004, 0.13, cz + 0.035]);
  push('stone', new THREE.BoxGeometry(0.07, 0.025, 0.15), [xMax + 0.035, 0.0125, cz]);
  // Hanging lantern next to door
  push('iron', new THREE.BoxGeometry(0.03, 0.01, 0.01), [xMax + 0.015, 0.255, cz + 0.10]);
  push('window', new THREE.BoxGeometry(0.024, 0.032, 0.024), [xMax + 0.025, 0.232, cz + 0.10]);
  push('iron', new THREE.ConeGeometry(0.02, 0.018, 4), [xMax + 0.025, 0.254, cz + 0.10], [0, Math.PI / 4, 0]);

  // 4. Glass Panels (walls + roof + propped-open roof vents)
  push('glass', new THREE.PlaneGeometry(lenX - 0.02, 0.24), [cx, 0.22, zMax - 0.015]);
  push('glass', new THREE.PlaneGeometry(lenX - 0.02, 0.24), [cx, 0.22, zMin + 0.015]);
  push('glass', new THREE.PlaneGeometry(widZ - 0.02, 0.24), [xMin + 0.015, 0.22, cz], [0, Math.PI / 2, 0]);
  // Gable triangles (glass)
  const gableGlass = new THREE.Shape();
  gableGlass.moveTo(-widZ / 2, 0);
  gableGlass.lineTo(widZ / 2, 0);
  gableGlass.lineTo(0, ridgeY - wallTop);
  gableGlass.closePath();
  push('glass', new THREE.ShapeGeometry(gableGlass), [xMin + 0.015, wallTop, cz], [0, Math.PI / 2, 0]);
  push('glass', new THREE.ShapeGeometry(gableGlass), [xMax - 0.015, wallTop, cz], [0, Math.PI / 2, 0]);

  // Roof glass planes
  push('glass', new THREE.PlaneGeometry(lenX + 0.01, slopeLen), [cx, (wallTop + ridgeY) / 2, cz - widZ / 4], [Math.PI / 2 - slopeAngle, 0, 0]);
  push('glass', new THREE.PlaneGeometry(lenX + 0.01, slopeLen), [cx, (wallTop + ridgeY) / 2, cz + widZ / 4], [Math.PI / 2 + slopeAngle, 0, 0]);

  // 2 Propped-open Roof Vents on front (+Z) roof slope (thin perimeter frame + glass pane)
  for (const vx of [cx - 0.01, cx + 0.18]) {
    const vy = 0.505;
    const vz = cz + 0.075;
    const ventRot: [number, number, number] = [0.28, 0, 0];
    push('wood', new THREE.BoxGeometry(0.14, 0.014, 0.014), [vx, vy + 0.015, vz - 0.048], ventRot);
    push('wood', new THREE.BoxGeometry(0.14, 0.014, 0.014), [vx, vy - 0.012, vz + 0.048], ventRot);
    push('wood', new THREE.BoxGeometry(0.014, 0.014, 0.105), [vx - 0.063, vy, vz], ventRot);
    push('wood', new THREE.BoxGeometry(0.014, 0.014, 0.105), [vx + 0.063, vy, vz], ventRot);
    push('glass', new THREE.PlaneGeometry(0.12, 0.09), [vx, vy, vz], [Math.PI / 2 + 0.28, 0, 0]);
  }

  // 5. Interior Shelving & Lush Potted Plants (visible through glass)
  push('woodLight', new THREE.BoxGeometry(0.46, 0.016, 0.09), [cx - 0.02, 0.14, zMin + 0.08]);
  push('woodLight', new THREE.BoxGeometry(0.46, 0.016, 0.09), [cx - 0.02, 0.25, zMin + 0.08]);
  const innerPots: [number, number, number, 'foliage' | 'flowerPink' | 'flowerYellow'][] = [
    [cx - 0.18, 0.17, zMin + 0.08, 'foliage'],
    [cx - 0.08, 0.17, zMin + 0.08, 'flowerPink'],
    [cx + 0.02, 0.17, zMin + 0.08, 'foliage'],
    [cx + 0.12, 0.17, zMin + 0.08, 'flowerYellow'],
    [cx - 0.14, 0.28, zMin + 0.08, 'flowerYellow'],
    [cx - 0.02, 0.28, zMin + 0.08, 'foliage'],
    [cx + 0.10, 0.28, zMin + 0.08, 'flowerPink'],
    [cx - 0.18, 0.06, cz + 0.03, 'foliage'],
    [cx - 0.05, 0.07, cz + 0.05, 'foliage'],
  ];
  for (const [px, py, pz, topMat] of innerPots) {
    push('terracotta', new THREE.CylinderGeometry(0.022, 0.016, 0.032, 7), [px, py, pz]);
    push(topMat, new THREE.DodecahedronGeometry(0.03, 0), [px, py + 0.032, pz]);
  }
  // Hanging plant baskets inside
  for (const hx of [cx - 0.12, cx + 0.08]) {
    push('terracotta', new THREE.CylinderGeometry(0.024, 0.015, 0.025, 7), [hx, 0.36, cz]);
    push('foliageLight', new THREE.DodecahedronGeometry(0.032, 0), [hx, 0.38, cz]);
  }

  // 6. Exterior Potting Bench, Barrel, Wheelbarrow & Planters
  // Potting bench along +Z front-left wall
  const benchZ = zMax + 0.075;
  push('woodLight', new THREE.BoxGeometry(0.26, 0.018, 0.095), [cx - 0.10, 0.13, benchZ]);
  push('woodLight', new THREE.BoxGeometry(0.24, 0.014, 0.08), [cx - 0.10, 0.055, benchZ]);
  for (const lx of [cx - 0.21, cx + 0.01]) {
    for (const lz of [benchZ - 0.038, benchZ + 0.038]) {
      push('wood', new THREE.BoxGeometry(0.018, 0.13, 0.018), [lx, 0.065, lz]);
    }
  }
  // Pots & watering can on potting bench
  push('terracotta', new THREE.CylinderGeometry(0.02, 0.014, 0.028, 7), [cx - 0.17, 0.153, benchZ]);
  push('flowerPink', new THREE.DodecahedronGeometry(0.024, 0), [cx - 0.17, 0.18, benchZ]);
  push('terracotta', new THREE.CylinderGeometry(0.016, 0.012, 0.022, 7), [cx - 0.11, 0.15, benchZ + 0.01]);
  push('iron', new THREE.CylinderGeometry(0.016, 0.018, 0.028, 7), [cx - 0.03, 0.154, benchZ]);

  // Wooden rain barrel at front-left corner
  push('wood', new THREE.CylinderGeometry(0.042, 0.038, 0.11, 8), [xMin - 0.04, 0.055, zMax - 0.02]);
  push('iron', new THREE.CylinderGeometry(0.043, 0.043, 0.012, 8), [xMin - 0.04, 0.08, zMax - 0.02]);

  // Tiny wheelbarrow by potting bench
  push('foliage', new THREE.BoxGeometry(0.07, 0.035, 0.055), [cx + 0.10, 0.05, benchZ + 0.03]);
  push('iron', new THREE.CylinderGeometry(0.02, 0.02, 0.014, 8), [cx + 0.15, 0.022, benchZ + 0.03], [Math.PI / 2, 0, 0]);
  push('wood', new THREE.BoxGeometry(0.05, 0.01, 0.01), [cx + 0.05, 0.04, benchZ + 0.015]);
  push('wood', new THREE.BoxGeometry(0.05, 0.01, 0.01), [cx + 0.05, 0.04, benchZ + 0.045]);

  // Potted plants & planter box by the front door (+X)
  push('terracotta', new THREE.CylinderGeometry(0.022, 0.016, 0.032, 7), [xMax + 0.035, 0.016, cz + 0.12]);
  push('foliage', new THREE.DodecahedronGeometry(0.028, 0), [xMax + 0.035, 0.048, cz + 0.12]);
  push('wood', new THREE.BoxGeometry(0.055, 0.035, 0.11), [xMax + 0.045, 0.0175, cz - 0.13]);
  push('flowerYellow', new THREE.DodecahedronGeometry(0.024, 0), [xMax + 0.045, 0.048, cz - 0.11]);
  push('flowerPink', new THREE.DodecahedronGeometry(0.024, 0), [xMax + 0.045, 0.048, cz - 0.15]);

  // 7. Climbing Ivy / Vines over roof & corners
  const vineSpots: [number, number, number][] = [
    [xMin + 0.02, 0.36, zMax - 0.02],
    [xMin + 0.08, 0.43, zMax - 0.08],
    [xMin + 0.14, 0.50, zMax - 0.15],
    [xMax - 0.02, 0.36, zMax - 0.02],
    [xMax - 0.04, 0.44, zMax - 0.10],
    [xMax - 0.02, 0.25, zMax - 0.02],
    [cx + 0.05, 0.54, cz],
  ];
  for (const [vx, vy, vz] of vineSpots) {
    push('foliageLight', new THREE.DodecahedronGeometry(0.028, 0), [vx, vy, vz]);
  }

  // Merge all static geometry per material
  const keys = Object.keys(buckets) as MatKey[];
  for (const key of keys) {
    const list = buckets[key];
    if (list.length === 0) continue;
    const merged = mergeGeometries(list, false);
    for (const item of list) item.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, MATS[key]);
    mesh.castShadow = key !== 'glass' && key !== 'window';
    mesh.receiveShadow = key !== 'glass';
    g.add(mesh);
  }

  return { group: g, windowMat: MATS.window };
}
