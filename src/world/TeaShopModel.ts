import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PALETTE = {
  stucco: 0xf4ebd9,
  woodDark: 0x6b4730,
  woodMid: 0x8f6242,
  woodLight: 0xb08057,
  roof: 0xc86448,
  roofAlt: 0xa85038,
  moss: 0x7c9a58,
  awningGreen: 0x6d8f58,
  awningDark: 0x567344,
  stone: 0x7d7b78,
  stoneLight: 0x999690,
  ceramic: 0xe8dfd0,
  teaAmber: 0xd49a45,
  iron: 0x3b3836,
  glow: 0xffd078,
  smoke: 0xf5efe6,
  foliage: 0x5e8a47,
};

const MATS = {
  stucco: new THREE.MeshStandardMaterial({ color: PALETTE.stucco, roughness: 0.88 }),
  woodDark: new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.88 }),
  woodMid: new THREE.MeshStandardMaterial({ color: PALETTE.woodMid, roughness: 0.85 }),
  woodLight: new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.85 }),
  roof: new THREE.MeshStandardMaterial({ color: PALETTE.roof, roughness: 0.78 }),
  roofAlt: new THREE.MeshStandardMaterial({ color: PALETTE.roofAlt, roughness: 0.8 }),
  moss: new THREE.MeshStandardMaterial({ color: PALETTE.moss, roughness: 0.92 }),
  awningGreen: new THREE.MeshStandardMaterial({ color: PALETTE.awningGreen, roughness: 0.82 }),
  awningDark: new THREE.MeshStandardMaterial({ color: PALETTE.awningDark, roughness: 0.85 }),
  stone: new THREE.MeshStandardMaterial({ color: PALETTE.stone, roughness: 0.92 }),
  stoneLight: new THREE.MeshStandardMaterial({ color: PALETTE.stoneLight, roughness: 0.9 }),
  ceramic: new THREE.MeshStandardMaterial({ color: PALETTE.ceramic, roughness: 0.5 }),
  teaAmber: new THREE.MeshStandardMaterial({ color: PALETTE.teaAmber, roughness: 0.55 }),
  iron: new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.8 }),
  foliage: new THREE.MeshStandardMaterial({ color: PALETTE.foliage, roughness: 0.88 }),
  smoke: new THREE.MeshStandardMaterial({ color: PALETTE.smoke, roughness: 0.95, flatShading: true }),
  window: new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.9,
    roughness: 0.3,
  }),
};

const SMOKE_GEO = new THREE.IcosahedronGeometry(0.042, 0);

type MatKey = keyof typeof MATS;

export interface TeaShopResult {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  smokePuffs: THREE.Mesh[];
}

export function createCozyTeaShop(): TeaShopResult {
  const g = new THREE.Group();
  const buckets: Record<MatKey, THREE.BufferGeometry[]> = {
    stucco: [],
    woodDark: [],
    woodMid: [],
    woodLight: [],
    roof: [],
    roofAlt: [],
    moss: [],
    awningGreen: [],
    awningDark: [],
    stone: [],
    stoneLight: [],
    ceramic: [],
    teaAmber: [],
    iron: [],
    foliage: [],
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

  // 1. Compact stone plinth & low wooden veranda deck (only under counter + entrance, no wide tile floor)
  push('stone', new THREE.BoxGeometry(0.66, 0.04, 0.44), [0.0, 0.02, -0.09]);
  // Wooden veranda deck on front-left (tea counter area) & front-right (door steps)
  push('woodMid', new THREE.BoxGeometry(0.42, 0.04, 0.24), [-0.14, 0.02, 0.22]);
  push('woodDark', new THREE.BoxGeometry(0.44, 0.015, 0.02), [-0.14, 0.035, 0.34]);
  // Entrance porch + steps on front-right
  push('woodMid', new THREE.BoxGeometry(0.24, 0.05, 0.16), [0.21, 0.025, 0.21]);
  push('woodLight', new THREE.BoxGeometry(0.18, 0.025, 0.06), [0.21, 0.0125, 0.31]);

  // 2. Main Tea Shop body (left-center) + Gable prism
  push('stucco', new THREE.BoxGeometry(0.62, 0.34, 0.42), [0.0, 0.21, -0.09]);

  const mainGableShape = new THREE.Shape();
  mainGableShape.moveTo(-0.21, 0);
  mainGableShape.lineTo(0.21, 0);
  mainGableShape.lineTo(0, 0.21);
  mainGableShape.closePath();
  push(
    'stucco',
    new THREE.ExtrudeGeometry(mainGableShape, { depth: 0.62, bevelEnabled: false }),
    [-0.31, 0.38, -0.09],
    [0, Math.PI / 2, 0],
  );

  // Half-timbering on main body sides
  for (const sx of [-0.31, 0.31]) {
    push('woodDark', new THREE.BoxGeometry(0.022, 0.34, 0.022), [sx, 0.21, 0.115]);
    push('woodDark', new THREE.BoxGeometry(0.022, 0.34, 0.022), [sx, 0.21, -0.295]);
    push('woodDark', new THREE.BoxGeometry(0.022, 0.022, 0.42), [sx, 0.38, -0.09]);
    push('woodDark', new THREE.BoxGeometry(0.022, 0.19, 0.022), [sx, 0.475, -0.09]);
  }
  // Diagonal timber braces on left wall
  push('woodDark', new THREE.BoxGeometry(0.018, 0.16, 0.018), [-0.312, 0.45, -0.15], [0.55, 0, 0]);
  push('woodDark', new THREE.BoxGeometry(0.018, 0.16, 0.018), [-0.312, 0.45, -0.03], [-0.55, 0, 0]);

  // 3. Cross-Gable Front Entrance Wing (right side, +X, +Z)
  push('stucco', new THREE.BoxGeometry(0.26, 0.34, 0.22), [0.21, 0.21, 0.08]);
  const frontGableShape = new THREE.Shape();
  frontGableShape.moveTo(-0.13, 0);
  frontGableShape.lineTo(0.13, 0);
  frontGableShape.lineTo(0, 0.15);
  frontGableShape.closePath();
  push(
    'stucco',
    new THREE.ExtrudeGeometry(frontGableShape, { depth: 0.24, bevelEnabled: false }),
    [0.21, 0.38, -0.04],
  );
  // Half-timbering on entrance wing
  push('woodDark', new THREE.BoxGeometry(0.02, 0.34, 0.02), [0.085, 0.21, 0.185]);
  push('woodDark', new THREE.BoxGeometry(0.02, 0.34, 0.02), [0.335, 0.21, 0.185]);
  push('woodDark', new THREE.BoxGeometry(0.26, 0.022, 0.02), [0.21, 0.38, 0.185]);
  push('woodDark', new THREE.BoxGeometry(0.018, 0.14, 0.018), [0.21, 0.45, 0.19]);

  // 4. Main Pitched Roof + Cross-Gable Roof
  const mainSlope = Math.atan2(0.21, 0.21); // 45 deg
  push('roof', new THREE.BoxGeometry(0.68, 0.034, 0.33), [0.0, 0.485, -0.205], [-mainSlope, 0, 0]);
  push('roof', new THREE.BoxGeometry(0.68, 0.034, 0.33), [0.0, 0.485, 0.025], [mainSlope, 0, 0]);
  push('woodDark', new THREE.BoxGeometry(0.69, 0.034, 0.04), [0.0, 0.59, -0.09]);

  // Cross-gable roof slopes
  const wingSlope = Math.atan2(0.15, 0.13);
  push('roofAlt', new THREE.BoxGeometry(0.19, 0.03, 0.27), [0.145, 0.455, 0.08], [0, 0, wingSlope]);
  push('roofAlt', new THREE.BoxGeometry(0.19, 0.03, 0.27), [0.275, 0.455, 0.08], [0, 0, -wingSlope]);
  push('woodDark', new THREE.BoxGeometry(0.034, 0.034, 0.28), [0.21, 0.53, 0.08]);

  // Moss patches on roof
  push('moss', new THREE.BoxGeometry(0.12, 0.018, 0.09), [-0.14, 0.53, -0.01], [mainSlope, 0, 0]);
  push('moss', new THREE.BoxGeometry(0.09, 0.018, 0.08), [0.06, 0.50, -0.17], [-mainSlope, 0, 0]);
  push('moss', new THREE.BoxGeometry(0.07, 0.016, 0.07), [0.26, 0.47, 0.05], [0, 0, -wingSlope]);

  // 5. Iconic Octagonal Tea-House Cupola on roof ridge
  push('woodDark', new THREE.CylinderGeometry(0.095, 0.105, 0.03, 8), [-0.08, 0.60, -0.09]);
  push('stucco', new THREE.CylinderGeometry(0.082, 0.082, 0.11, 8), [-0.08, 0.67, -0.09]);
  push('window', new THREE.CylinderGeometry(0.085, 0.085, 0.055, 8), [-0.08, 0.67, -0.09]);
  // Cupola vertical corner posts
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    push(
      'woodDark',
      new THREE.BoxGeometry(0.016, 0.115, 0.016),
      [-0.08 + Math.cos(ang) * 0.08, 0.67, -0.09 + Math.sin(ang) * 0.08],
    );
  }
  push('roof', new THREE.ConeGeometry(0.115, 0.11, 8), [-0.08, 0.78, -0.09]);
  push('woodDark', new THREE.SphereGeometry(0.018, 6, 5), [-0.08, 0.84, -0.09]);

  // 6. Front Dormer Window (left roof slope)
  push('stucco', new THREE.BoxGeometry(0.11, 0.09, 0.11), [-0.14, 0.45, 0.05]);
  push('window', new THREE.BoxGeometry(0.065, 0.055, 0.02), [-0.14, 0.45, 0.105]);
  push('roofAlt', new THREE.ConeGeometry(0.095, 0.075, 4), [-0.14, 0.525, 0.055], [0, Math.PI / 4, 0]);
  push('woodDark', new THREE.BoxGeometry(0.09, 0.022, 0.03), [-0.14, 0.41, 0.115]);
  push('foliage', new THREE.BoxGeometry(0.08, 0.02, 0.024), [-0.14, 0.428, 0.115]);

  // 7. Tea Counter & Sage-Green Awning (front-left)
  // Awning extending from left-front wall over the tea counter
  push('awningGreen', new THREE.BoxGeometry(0.24, 0.022, 0.15), [-0.19, 0.30, 0.17], [0.42, 0, 0]);
  push('awningDark', new THREE.BoxGeometry(0.24, 0.028, 0.018), [-0.19, 0.265, 0.235]);
  // Wooden tea counter & posts
  push('woodLight', new THREE.BoxGeometry(0.23, 0.025, 0.09), [-0.19, 0.17, 0.17]);
  push('woodDark', new THREE.BoxGeometry(0.21, 0.12, 0.06), [-0.19, 0.10, 0.15]);
  // Window behind counter
  push('window', new THREE.BoxGeometry(0.18, 0.10, 0.02), [-0.19, 0.23, 0.115]);
  // 3 Wooden bar stools in front of tea counter
  for (const sx of [-0.26, -0.19, -0.12]) {
    push('woodLight', new THREE.CylinderGeometry(0.024, 0.024, 0.016, 8), [sx, 0.105, 0.26]);
    push('woodDark', new THREE.CylinderGeometry(0.008, 0.012, 0.065, 6), [sx, 0.07, 0.26]);
  }
  // Tiny teapot & cups on counter
  push('ceramic', new THREE.SphereGeometry(0.018, 7, 6), [-0.16, 0.195, 0.17]);
  push('teaAmber', new THREE.CylinderGeometry(0.012, 0.012, 0.024, 7), [-0.24, 0.195, 0.17]);
  push('ceramic', new THREE.CylinderGeometry(0.009, 0.007, 0.014, 6), [-0.20, 0.19, 0.18]);

  // 8. Bay Window Display (center-front, between counter & entrance wing)
  push('woodDark', new THREE.BoxGeometry(0.14, 0.18, 0.07), [0.005, 0.19, 0.135]);
  push('window', new THREE.BoxGeometry(0.115, 0.14, 0.075), [0.005, 0.19, 0.138]);
  push('woodMid', new THREE.BoxGeometry(0.15, 0.02, 0.08), [0.005, 0.285, 0.135]);
  push('woodMid', new THREE.BoxGeometry(0.15, 0.02, 0.08), [0.005, 0.095, 0.135]);
  // Tea jars visible on bay window shelf
  push('teaAmber', new THREE.CylinderGeometry(0.012, 0.012, 0.025, 6), [-0.025, 0.16, 0.155]);
  push('ceramic', new THREE.CylinderGeometry(0.012, 0.012, 0.025, 6), [0.02, 0.16, 0.155]);

  // 9. Entrance Door, Lantern, Chalkboard & Hanging Teapot Sign (right wing)
  push('woodMid', new THREE.BoxGeometry(0.095, 0.18, 0.025), [0.20, 0.135, 0.19]);
  push('woodDark', new THREE.BoxGeometry(0.115, 0.195, 0.018), [0.20, 0.14, 0.185]);
  push('iron', new THREE.SphereGeometry(0.009, 5, 5), [0.23, 0.13, 0.205]);
  // Upper gable window on entrance wing
  push('window', new THREE.BoxGeometry(0.06, 0.05, 0.02), [0.21, 0.43, 0.192]);
  // Hanging lantern next to door
  push('iron', new THREE.BoxGeometry(0.012, 0.012, 0.03), [0.28, 0.24, 0.205]);
  push('window', new THREE.BoxGeometry(0.026, 0.035, 0.026), [0.28, 0.215, 0.215]);
  push('iron', new THREE.ConeGeometry(0.022, 0.02, 4), [0.28, 0.24, 0.215], [0, Math.PI / 4, 0]);

  // Hanging Teapot Sign on right corner
  push('iron', new THREE.BoxGeometry(0.10, 0.012, 0.012), [0.37, 0.30, 0.16]);
  push('iron', new THREE.BoxGeometry(0.01, 0.04, 0.01), [0.40, 0.28, 0.16]);
  push('teaAmber', new THREE.SphereGeometry(0.032, 8, 7), [0.40, 0.24, 0.16]);
  push('teaAmber', new THREE.CylinderGeometry(0.009, 0.012, 0.028, 6), [0.435, 0.25, 0.16], [0, 0, -0.7]);
  push('woodDark', new THREE.CylinderGeometry(0.012, 0.012, 0.014, 6), [0.40, 0.272, 0.16]);

  // Chalkboard menu & potted plant on right steps
  push('woodDark', new THREE.BoxGeometry(0.045, 0.075, 0.014), [0.295, 0.085, 0.25], [-0.2, 0.25, 0]);
  push('iron', new THREE.BoxGeometry(0.035, 0.05, 0.016), [0.295, 0.09, 0.252], [-0.2, 0.25, 0]);
  push('roof', new THREE.CylinderGeometry(0.024, 0.018, 0.032, 7), [0.11, 0.065, 0.24]);
  push('foliage', new THREE.DodecahedronGeometry(0.028, 0), [0.11, 0.095, 0.24]);

  // 10. Side Window, Firewood Stack & Climbing Vine
  push('window', new THREE.BoxGeometry(0.02, 0.09, 0.09), [-0.312, 0.22, -0.09]);
  push('woodDark', new THREE.BoxGeometry(0.026, 0.105, 0.105), [-0.308, 0.22, -0.09]);
  push('window', new THREE.BoxGeometry(0.02, 0.09, 0.09), [0.312, 0.22, -0.14]);
  push('woodDark', new THREE.BoxGeometry(0.026, 0.105, 0.105), [0.308, 0.22, -0.14]);

  // Firewood logs on left side
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3 - row; col++) {
      push(
        'woodLight',
        new THREE.CylinderGeometry(0.015, 0.015, 0.09, 6),
        [-0.355, 0.02 + row * 0.024, -0.18 + col * 0.03 + row * 0.015],
        [0, 0, Math.PI / 2],
      );
    }
  }
  // Climbing vine on front-left corner
  push('foliage', new THREE.DodecahedronGeometry(0.03, 0), [-0.30, 0.12, 0.12]);
  push('foliage', new THREE.DodecahedronGeometry(0.026, 0), [-0.29, 0.20, 0.12]);
  push('foliage', new THREE.DodecahedronGeometry(0.024, 0), [-0.27, 0.28, 0.12]);

  // 11. Stone Chimney on right-back roof slope
  push('stone', new THREE.BoxGeometry(0.095, 0.30, 0.095), [0.16, 0.56, -0.18]);
  push('stoneLight', new THREE.BoxGeometry(0.115, 0.03, 0.115), [0.16, 0.715, -0.18]);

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

  // Lightweight animated chimney smoke puffs (3 small puffs)
  const smokePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(SMOKE_GEO, MATS.smoke);
    puff.position.set(0.16 + i * 0.02, 0.77 + i * 0.055, -0.18);
    const s = 0.65 + i * 0.22;
    puff.scale.set(s, s, s);
    g.add(puff);
    smokePuffs.push(puff);
  }

  return { group: g, windowMat: MATS.window, smokePuffs };
}
