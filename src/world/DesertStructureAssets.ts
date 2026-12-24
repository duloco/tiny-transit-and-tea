import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type DesertStructureKind =
  | 'adobe_house'
  | 'oasis_tent'
  | 'spice_market'
  | 'wind_tower'
  | 'sandstone_station';

const C = {
  adobeLight: 0xe8cca0,
  adobeMid: 0xd9b483,
  adobeDark: 0xc29563,
  plinth: 0xab8257,
  woodDark: 0x5c3e27,
  woodMid: 0x845a39,
  woodLight: 0xb18358,
  terracotta: 0xc46b47,
  terracottaDark: 0xa35334,
  turquoise: 0x4b9aa3,
  turquoiseLight: 0x6bb8c0,
  turquoiseDark: 0x35747c,
  cream: 0xf5ebd6,
  saffron: 0xe4ac3e,
  paprika: 0xc94a36,
  turmeric: 0xd97d2c,
  cardamom: 0x6c9452,
  indigo: 0x48628c,
  burlap: 0xc6a97d,
  brass: 0xd6a64c,
  iron: 0x3e3b38,
  clockFace: 0xf9f2e4,
  smoke: 0xf7f0e2,
  rugRed: 0xb84a39,
};

const opaqueMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  metalness: 0.0,
  flatShading: true,
});

const smokeMat = new THREE.MeshStandardMaterial({
  color: C.smoke,
  roughness: 0.96,
  flatShading: true,
});

const templateCache = new Map<DesertStructureKind, THREE.BufferGeometry>();

const _color = new THREE.Color();
const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

function push(
  bucket: THREE.BufferGeometry[],
  rawGeo: THREE.BufferGeometry,
  hex: number,
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  rawGeo.dispose();

  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _pos.set(px, py, pz);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  geo.applyMatrix4(_mat);

  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  _color.setHex(hex);
  for (let i = 0; i < count; i++) {
    const idx = i * 3;
    colors[idx] = _color.r;
    colors[idx + 1] = _color.g;
    colors[idx + 2] = _color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  bucket.push(geo);
}

function makeWindowMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffc864,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
}

function addSmokePuffs(
  group: THREE.Group,
  bx: number,
  by: number,
  bz: number,
  count = 3,
): THREE.Mesh[] {
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const r = 0.036 + i * 0.01;
    const puffGeo = new THREE.IcosahedronGeometry(r, 0);
    const puff = new THREE.Mesh(puffGeo, smokeMat);
    const px = bx + i * 0.012;
    const py = by + i * 0.055;
    const pz = bz - i * 0.008;
    puff.position.set(px, py, pz);
    puff.userData.baseX = px;
    puff.userData.baseY = py;
    puff.userData.baseZ = pz;
    puff.userData.phase = i * 1.4;
    puff.castShadow = false;
    group.add(puff);
    puffs.push(puff);
  }
  return puffs;
}

function addWindowMesh(
  group: THREE.Group,
  winMat: THREE.MeshStandardMaterial,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rotY = 0,
): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), winMat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  group.add(m);
}

function addAmphora(
  bucket: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  s = 1,
  hex = C.terracotta,
): void {
  push(bucket, new THREE.CylinderGeometry(0.032 * s, 0.022 * s, 0.052 * s, 7), hex, x, y + 0.026 * s, z);
  push(bucket, new THREE.CylinderGeometry(0.02 * s, 0.032 * s, 0.038 * s, 7), hex, x, y + 0.071 * s, z);
  push(bucket, new THREE.CylinderGeometry(0.016 * s, 0.016 * s, 0.02 * s, 7), C.terracottaDark, x, y + 0.098 * s, z);
  push(bucket, new THREE.CylinderGeometry(0.022 * s, 0.018 * s, 0.01 * s, 7), C.terracottaDark, x, y + 0.112 * s, z);
}

function addParapetBeams(
  bucket: THREE.BufferGeometry[],
  cx: number,
  y: number,
  cz: number,
  halfW: number,
  halfD: number,
  countZ = 3,
): void {
  for (let i = 0; i < countZ; i++) {
    const t = countZ === 1 ? 0 : (i / (countZ - 1)) * 2 - 1;
    const pz = cz + t * halfD * 0.68;
    push(
      bucket,
      new THREE.CylinderGeometry(0.014, 0.014, halfW * 2 + 0.12, 5),
      C.woodDark,
      cx,
      y,
      pz,
      0,
      0,
      Math.PI / 2,
    );
  }
}

function buildAdobeHouseGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Ground sandstone apron & foundation
  push(b, new THREE.BoxGeometry(0.84, 0.04, 0.84), C.adobeDark, 0, 0.02, 0);
  // Lower main adobe volume
  push(b, new THREE.BoxGeometry(0.68, 0.34, 0.62), C.adobeLight, -0.02, 0.21, -0.02);
  // Battered plinth band
  push(b, new THREE.BoxGeometry(0.71, 0.07, 0.65), C.plinth, -0.02, 0.075, -0.02);
  // Corner adobe buttresses
  for (const [bx, bz] of [[-0.36, 0.28], [0.32, 0.28], [-0.36, -0.32], [0.32, -0.32]]) {
    push(b, new THREE.BoxGeometry(0.07, 0.26, 0.07), C.adobeMid, bx, 0.17, bz);
  }
  // Parapet walls on lower roof
  push(b, new THREE.BoxGeometry(0.72, 0.07, 0.045), C.adobeMid, -0.02, 0.415, 0.285);
  push(b, new THREE.BoxGeometry(0.72, 0.07, 0.045), C.adobeMid, -0.02, 0.415, -0.325);
  push(b, new THREE.BoxGeometry(0.045, 0.07, 0.64), C.adobeMid, -0.36, 0.415, -0.02);
  push(b, new THREE.BoxGeometry(0.045, 0.07, 0.64), C.adobeMid, 0.32, 0.415, -0.02);
  addParapetBeams(b, -0.02, 0.35, -0.02, 0.34, 0.31, 4);

  // Upper cozy adobe room offset back-left
  push(b, new THREE.BoxGeometry(0.38, 0.25, 0.36), C.adobeLight, -0.14, 0.505, -0.12);
  push(b, new THREE.BoxGeometry(0.42, 0.055, 0.04), C.adobeMid, -0.14, 0.655, 0.055);
  push(b, new THREE.BoxGeometry(0.42, 0.055, 0.04), C.adobeMid, -0.14, 0.655, -0.295);
  push(b, new THREE.BoxGeometry(0.04, 0.055, 0.38), C.adobeMid, -0.33, 0.655, -0.12);
  push(b, new THREE.BoxGeometry(0.04, 0.055, 0.38), C.adobeMid, 0.05, 0.655, -0.12);
  addParapetBeams(b, -0.14, 0.60, -0.12, 0.19, 0.18, 3);

  // Small adobe chimney on upper terrace
  push(b, new THREE.BoxGeometry(0.095, 0.14, 0.095), C.adobeDark, -0.26, 0.69, -0.22);
  push(b, new THREE.BoxGeometry(0.115, 0.024, 0.115), C.terracotta, -0.26, 0.765, -0.22);

  // Woven terracotta rug laid on the lower roof terrace
  push(b, new THREE.BoxGeometry(0.22, 0.012, 0.16), C.rugRed, 0.16, 0.386, 0.06, 0, 0.12, 0);
  push(b, new THREE.BoxGeometry(0.16, 0.014, 0.11), C.saffron, 0.16, 0.387, 0.06, 0, 0.12, 0);

  // Wooden terrace ladder leaning on front-right wall
  push(b, new THREE.BoxGeometry(0.02, 0.42, 0.02), C.woodDark, 0.21, 0.22, 0.34, -0.24, 0, 0);
  push(b, new THREE.BoxGeometry(0.02, 0.42, 0.02), C.woodDark, 0.30, 0.22, 0.34, -0.24, 0, 0);
  for (let i = 0; i < 4; i++) {
    const t = i * 0.09;
    push(b, new THREE.BoxGeometry(0.10, 0.014, 0.016), C.woodMid, 0.255, 0.10 + t, 0.365 - t * 0.24);
  }

  // Arched recessed turquoise doorway on +Z front
  push(b, new THREE.BoxGeometry(0.18, 0.21, 0.05), C.adobeDark, -0.06, 0.145, 0.29);
  push(b, new THREE.BoxGeometry(0.12, 0.16, 0.04), C.turquoise, -0.06, 0.125, 0.305);
  push(b, new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8), C.turquoise, -0.06, 0.205, 0.305, Math.PI / 2, 0, 0);
  push(b, new THREE.BoxGeometry(0.16, 0.025, 0.07), C.plinth, -0.06, 0.052, 0.315);

  // Turquoise cloth shade awning over front door
  push(b, new THREE.BoxGeometry(0.24, 0.016, 0.14), C.turquoiseLight, -0.06, 0.29, 0.35, 0.28, 0, 0);
  push(b, new THREE.CylinderGeometry(0.01, 0.01, 0.14, 5), C.woodDark, -0.17, 0.22, 0.40);
  push(b, new THREE.CylinderGeometry(0.01, 0.01, 0.14, 5), C.woodDark, 0.05, 0.22, 0.40);

  // Terracotta amphora jars near entrance & upper roof
  addAmphora(b, -0.24, 0.04, 0.34, 1.0, C.terracotta);
  addAmphora(b, -0.32, 0.04, 0.28, 0.72, C.adobeDark);
  addAmphora(b, 0.22, 0.38, -0.20, 0.78, C.terracotta);

  const merged = mergeGeometries(b, false);
  for (const g of b) g.dispose();
  if (!merged) throw new Error('Failed to merge adobe_house');
  merged.computeVertexNormals();
  return merged;
}

function buildOasisTentGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Sandstone octagonal platform + woven desert carpet
  push(b, new THREE.CylinderGeometry(0.41, 0.44, 0.048, 8), C.plinth, 0, 0.024, 0, 0, Math.PI / 8, 0);
  push(b, new THREE.BoxGeometry(0.56, 0.018, 0.56), C.rugRed, 0, 0.054, 0);
  push(b, new THREE.BoxGeometry(0.44, 0.02, 0.44), C.saffron, 0, 0.055, 0);
  push(b, new THREE.BoxGeometry(0.32, 0.022, 0.32), C.turquoise, 0, 0.056, 0);

  // 4 carved corner timber poles with brass finials
  for (const [px, pz] of [[-0.29, -0.29], [0.29, -0.29], [-0.29, 0.29], [0.29, 0.29]]) {
    push(b, new THREE.CylinderGeometry(0.02, 0.025, 0.40, 6), C.woodDark, px, 0.24, pz);
    push(b, new THREE.SphereGeometry(0.026, 6, 4), C.brass, px, 0.45, pz);
  }

  // Draped corner fabric curtains (rear closed, front gently parted)
  push(b, new THREE.BoxGeometry(0.58, 0.30, 0.028), C.cream, 0, 0.22, -0.29);
  push(b, new THREE.BoxGeometry(0.028, 0.30, 0.58), C.cream, -0.29, 0.22, 0);
  push(b, new THREE.BoxGeometry(0.028, 0.30, 0.30), C.turquoiseLight, 0.29, 0.22, -0.14);
  // Parted front drape accents
  push(b, new THREE.BoxGeometry(0.14, 0.28, 0.026), C.terracotta, -0.22, 0.21, 0.29, 0, 0, -0.14);
  push(b, new THREE.BoxGeometry(0.14, 0.28, 0.026), C.terracotta, 0.22, 0.21, 0.29, 0, 0, 0.14);

  // Pitched striped pyramidal canopy tent roof (4 alternating stripe tiers)
  push(b, new THREE.ConeGeometry(0.49, 0.14, 4), C.turquoise, 0, 0.48, 0, 0, Math.PI / 4, 0);
  push(b, new THREE.ConeGeometry(0.36, 0.15, 4), C.cream, 0, 0.56, 0, 0, Math.PI / 4, 0);
  push(b, new THREE.ConeGeometry(0.24, 0.15, 4), C.terracotta, 0, 0.64, 0, 0, Math.PI / 4, 0);
  push(b, new THREE.ConeGeometry(0.12, 0.12, 4), C.cream, 0, 0.72, 0, 0, Math.PI / 4, 0);
  // Ornate brass roof spire finial
  push(b, new THREE.CylinderGeometry(0.008, 0.014, 0.12, 5), C.brass, 0, 0.81, 0);
  push(b, new THREE.SphereGeometry(0.026, 6, 4), C.brass, 0, 0.84, 0);

  // Scalloped front valance trim
  for (let i = -2; i <= 2; i++) {
    push(
      b,
      new THREE.BoxGeometry(0.11, 0.045, 0.022),
      i % 2 === 0 ? C.saffron : C.terracotta,
      i * 0.115,
      0.40,
      0.32,
    );
  }

  // Interior low brass tea table + teapot + 3 colorful pouf cushions
  push(b, new THREE.CylinderGeometry(0.11, 0.11, 0.016, 8), C.brass, 0, 0.12, 0.02);
  push(b, new THREE.CylinderGeometry(0.03, 0.042, 0.06, 6), C.woodDark, 0, 0.09, 0.02);
  // Miniature brass teapot on table
  push(b, new THREE.SphereGeometry(0.026, 6, 5), C.brass, 0, 0.152, 0.02);
  push(b, new THREE.ConeGeometry(0.012, 0.026, 5), C.brass, 0, 0.184, 0.02);
  push(b, new THREE.BoxGeometry(0.012, 0.012, 0.032), C.brass, 0.028, 0.158, 0.02, -0.5, 0, 0);
  // Pouf cushions
  push(b, new THREE.CylinderGeometry(0.062, 0.068, 0.046, 7), C.terracotta, -0.15, 0.088, 0.08);
  push(b, new THREE.CylinderGeometry(0.062, 0.068, 0.046, 7), C.turquoiseLight, 0.15, 0.088, 0.08);
  push(b, new THREE.CylinderGeometry(0.058, 0.064, 0.046, 7), C.saffron, 0, 0.088, -0.15);

  // Small terracotta brazier & amphora near the front-right corner
  push(b, new THREE.CylinderGeometry(0.042, 0.032, 0.075, 6), C.iron, 0.25, 0.085, 0.25);
  addAmphora(b, -0.25, 0.048, 0.25, 0.9, C.terracotta);

  const merged = mergeGeometries(b, false);
  for (const g of b) g.dispose();
  if (!merged) throw new Error('Failed to merge oasis_tent');
  merged.computeVertexNormals();
  return merged;
}

function buildSpiceMarketGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Warm sandstone market pad
  push(b, new THREE.BoxGeometry(0.86, 0.042, 0.84), C.adobeDark, 0, 0.021, 0);

  // Rear adobe merchant wall & stepped parapet
  push(b, new THREE.BoxGeometry(0.74, 0.40, 0.20), C.adobeLight, 0, 0.24, -0.26);
  push(b, new THREE.BoxGeometry(0.78, 0.065, 0.24), C.adobeMid, 0, 0.465, -0.26);
  addParapetBeams(b, 0, 0.42, -0.26, 0.36, 0.12, 2);
  // Side adobe wing walls
  push(b, new THREE.BoxGeometry(0.08, 0.32, 0.26), C.adobeMid, -0.33, 0.20, -0.06);
  push(b, new THREE.BoxGeometry(0.08, 0.32, 0.26), C.adobeMid, 0.33, 0.20, -0.06);

  // Front wooden awning support poles
  push(b, new THREE.CylinderGeometry(0.02, 0.024, 0.32, 6), C.woodDark, -0.32, 0.20, 0.28);
  push(b, new THREE.CylinderGeometry(0.02, 0.024, 0.32, 6), C.woodDark, 0.32, 0.20, 0.28);

  // Vibrant striped sloped awning (terracotta & cream)
  const stripeCount = 7;
  const sw = 0.78 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -0.39 + sw * (i + 0.5);
    const col = i % 2 === 0 ? C.terracotta : C.cream;
    push(b, new THREE.BoxGeometry(sw + 0.004, 0.024, 0.54), col, sx, 0.39, 0.08, 0.26, 0, 0);
    // Cute hanging scalloped edge tab
    push(
      b,
      new THREE.BoxGeometry(sw * 0.88, 0.042, 0.018),
      i % 2 === 0 ? C.saffron : C.turquoise,
      sx,
      0.305,
      0.34,
    );
  }

  // Long wooden display counter facing +Z
  push(b, new THREE.BoxGeometry(0.58, 0.14, 0.18), C.woodMid, 0, 0.11, 0.12);
  push(b, new THREE.BoxGeometry(0.62, 0.024, 0.22), C.woodLight, 0, 0.185, 0.12);

  // 5 vibrant conical spice mounds on the counter
  const spices: [number, number][] = [
    [-0.22, C.saffron],
    [-0.11, C.paprika],
    [0.0, C.turmeric],
    [0.11, C.cardamom],
    [0.22, C.indigo],
  ];
  for (const [sx, col] of spices) {
    // Wooden bowl
    push(b, new THREE.CylinderGeometry(0.052, 0.042, 0.028, 7), C.woodDark, sx, 0.206, 0.12);
    // Spice cone mound
    push(b, new THREE.ConeGeometry(0.044, 0.062, 7), col, sx, 0.245, 0.12);
  }

  // Burlap grain sacks resting in front of counter
  push(b, new THREE.CylinderGeometry(0.052, 0.062, 0.12, 7), C.burlap, -0.22, 0.10, 0.28, 0.08, 0.2, 0.06);
  push(b, new THREE.CylinderGeometry(0.044, 0.054, 0.10, 7), C.burlap, -0.11, 0.09, 0.30, -0.06, 0.5, -0.05);
  push(b, new THREE.ConeGeometry(0.036, 0.038, 6), C.saffron, -0.22, 0.165, 0.28);

  // Hanging woven desert rug draped over right wing wall
  push(b, new THREE.BoxGeometry(0.02, 0.20, 0.16), C.rugRed, 0.375, 0.22, -0.04);
  push(b, new THREE.BoxGeometry(0.024, 0.13, 0.10), C.saffron, 0.376, 0.22, -0.04);

  // Small terracotta jars on left side
  addAmphora(b, 0.22, 0.04, 0.29, 0.92, C.terracotta);
  addAmphora(b, -0.31, 0.04, 0.12, 0.72, C.turquoise);

  // Wooden overhead spice signboard
  push(b, new THREE.BoxGeometry(0.30, 0.075, 0.022), C.woodDark, 0, 0.49, 0.30);
  push(b, new THREE.BoxGeometry(0.26, 0.05, 0.026), C.saffron, 0, 0.49, 0.30);

  const merged = mergeGeometries(b, false);
  for (const g of b) g.dispose();
  if (!merged) throw new Error('Failed to merge spice_market');
  merged.computeVertexNormals();
  return merged;
}

function buildWindTowerGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Octagonal sandstone base plinth
  push(b, new THREE.CylinderGeometry(0.42, 0.46, 0.08, 8), C.plinth, 0, 0.04, 0, 0, Math.PI / 8, 0);
  // Lower battered sandstone hall
  push(b, new THREE.BoxGeometry(0.56, 0.34, 0.56), C.adobeLight, 0, 0.25, 0);
  push(b, new THREE.BoxGeometry(0.60, 0.055, 0.60), C.adobeMid, 0, 0.44, 0);
  // Corner buttresses
  for (const [bx, bz] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]]) {
    push(b, new THREE.BoxGeometry(0.08, 0.36, 0.08), C.adobeDark, bx, 0.24, bz);
  }
  // Arched turquoise entrance door facing +Z
  push(b, new THREE.BoxGeometry(0.14, 0.19, 0.04), C.turquoise, 0, 0.175, 0.275);
  push(b, new THREE.CylinderGeometry(0.07, 0.07, 0.04, 8), C.turquoise, 0, 0.25, 0.275, Math.PI / 2, 0, 0);

  // Tall tapered Badgir (windcatcher) tower shaft
  push(b, new THREE.BoxGeometry(0.38, 0.56, 0.38), C.adobeLight, 0, 0.74, 0);
  // Protruding cedar scaffolding beams on 2 tiers
  for (const by of [0.56, 0.84]) {
    for (let i = -1; i <= 1; i += 2) {
      push(b, new THREE.CylinderGeometry(0.013, 0.013, 0.50, 5), C.woodDark, 0, by, i * 0.11, 0, 0, Math.PI / 2);
      push(b, new THREE.CylinderGeometry(0.013, 0.013, 0.50, 5), C.woodDark, i * 0.11, by, 0, Math.PI / 2, 0, 0);
    }
  }
  // Recessed vertical wind-scoop louver fins on all 4 sides
  for (const rotY of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    for (const ox of [-0.09, 0, 0.09]) {
      const fx = ox * cos + 0.19 * sin;
      const fz = -ox * sin + 0.19 * cos;
      push(b, new THREE.BoxGeometry(0.026, 0.32, 0.036), C.adobeDark, fx, 0.78, fz, 0, rotY, 0);
    }
  }

  // Upper observation parapet terrace & brass railing
  push(b, new THREE.BoxGeometry(0.48, 0.055, 0.48), C.adobeMid, 0, 1.035, 0);
  for (const [rx, rz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
    push(b, new THREE.CylinderGeometry(0.012, 0.014, 0.12, 5), C.brass, rx, 1.12, rz);
  }
  push(b, new THREE.BoxGeometry(0.46, 0.016, 0.016), C.brass, 0, 1.175, 0.22);
  push(b, new THREE.BoxGeometry(0.46, 0.016, 0.016), C.brass, 0, 1.175, -0.22);
  push(b, new THREE.BoxGeometry(0.016, 0.016, 0.46), C.brass, 0.22, 1.175, 0);
  push(b, new THREE.BoxGeometry(0.016, 0.016, 0.46), C.brass, -0.22, 1.175, 0);

  // Turquoise ribbed desert observatory dome
  push(b, new THREE.CylinderGeometry(0.18, 0.19, 0.10, 10), C.adobeLight, 0, 1.11, 0);
  push(b, new THREE.SphereGeometry(0.185, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), C.turquoise, 0, 1.15, 0);
  // Brass dome finial & skyward telescope barrel
  push(b, new THREE.CylinderGeometry(0.008, 0.014, 0.09, 5), C.brass, 0, 1.37, 0);
  push(b, new THREE.SphereGeometry(0.022, 6, 4), C.brass, 0, 1.41, 0);
  push(b, new THREE.CylinderGeometry(0.028, 0.036, 0.20, 7), C.brass, 0.02, 1.24, 0.16, 1.05, 0, 0);
  push(b, new THREE.CylinderGeometry(0.034, 0.032, 0.03, 7), C.iron, 0.02, 1.29, 0.24, 1.05, 0, 0);

  // Base terracotta jars
  addAmphora(b, -0.28, 0.08, 0.30, 0.85, C.terracotta);
  addAmphora(b, 0.30, 0.08, -0.26, 0.78, C.terracottaDark);

  const merged = mergeGeometries(b, false);
  for (const g of b) g.dispose();
  if (!merged) throw new Error('Failed to merge wind_tower');
  merged.computeVertexNormals();
  return merged;
}

/**
 * 2x1 Sandstone Railway Station (anchor at x=0, partner at x=+1, front platform facing +Z).
 * Matches TrainStationModel dimensions & train stop behavior identically.
 */
function buildSandstoneStationGeo(): THREE.BufferGeometry {
  const b: THREE.BufferGeometry[] = [];
  // Wide elevated sandstone platform across 2x1 tiles
  push(b, new THREE.BoxGeometry(1.92, 0.08, 0.86), C.plinth, 0.5, 0.04, 0);
  push(b, new THREE.BoxGeometry(1.94, 0.02, 0.88), C.adobeDark, 0.5, 0.085, 0);

  // Main central adobe station hall
  push(b, new THREE.BoxGeometry(1.18, 0.42, 0.52), C.adobeLight, 0.46, 0.30, -0.10);
  // Stepped decorative parapet cornice
  push(b, new THREE.BoxGeometry(1.24, 0.06, 0.56), C.adobeMid, 0.46, 0.535, -0.10);
  // Small desert parapet merlons along the roofline
  for (let i = -3; i <= 3; i++) {
    push(b, new THREE.BoxGeometry(0.10, 0.055, 0.06), C.adobeLight, 0.46 + i * 0.165, 0.59, 0.15);
  }
  addParapetBeams(b, 0.46, 0.49, -0.10, 0.59, 0.26, 4);

  // Raised central clock pediment + round brass-rimmed station clock facing +Z
  push(b, new THREE.BoxGeometry(0.32, 0.18, 0.18), C.adobeLight, 0.46, 0.62, 0.08);
  push(b, new THREE.BoxGeometry(0.36, 0.04, 0.22), C.terracotta, 0.46, 0.72, 0.08);
  push(b, new THREE.CylinderGeometry(0.085, 0.085, 0.026, 12), C.brass, 0.46, 0.625, 0.175, Math.PI / 2, 0, 0);
  push(b, new THREE.CylinderGeometry(0.072, 0.072, 0.03, 12), C.clockFace, 0.46, 0.625, 0.178, Math.PI / 2, 0, 0);
  push(b, new THREE.BoxGeometry(0.01, 0.048, 0.01), C.iron, 0.46, 0.642, 0.196);
  push(b, new THREE.BoxGeometry(0.036, 0.01, 0.01), C.iron, 0.474, 0.625, 0.196);

  // Slender bell/minaret clock turret on the left end (-0.24)
  push(b, new THREE.BoxGeometry(0.30, 0.68, 0.34), C.adobeMid, -0.22, 0.43, -0.12);
  push(b, new THREE.BoxGeometry(0.34, 0.048, 0.38), C.adobeDark, -0.22, 0.785, -0.12);
  // Ribbed turquoise cupola on turret
  push(b, new THREE.SphereGeometry(0.145, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), C.turquoise, -0.22, 0.80, -0.12);
  push(b, new THREE.CylinderGeometry(0.008, 0.013, 0.08, 5), C.brass, -0.22, 0.98, -0.12);
  push(b, new THREE.SphereGeometry(0.02, 6, 4), C.brass, -0.22, 1.01, -0.12);

  // Small terracotta chimney on right side of station roof (for gentle smoke puffs)
  push(b, new THREE.BoxGeometry(0.10, 0.14, 0.10), C.adobeDark, 0.90, 0.62, -0.20);
  push(b, new THREE.BoxGeometry(0.12, 0.024, 0.12), C.terracotta, 0.90, 0.70, -0.20);

  // Front double arched turquoise ticket doors
  push(b, new THREE.BoxGeometry(0.24, 0.24, 0.04), C.turquoise, 0.46, 0.21, 0.155);
  push(b, new THREE.CylinderGeometry(0.12, 0.12, 0.04, 10), C.turquoise, 0.46, 0.31, 0.155, Math.PI / 2, 0, 0);
  push(b, new THREE.BoxGeometry(0.016, 0.28, 0.05), C.woodDark, 0.46, 0.23, 0.16);

  // Striped shade canopy across the front platform (+Z)
  const stripes = 11;
  const cw = 1.66 / stripes;
  for (let i = 0; i < stripes; i++) {
    const sx = -0.33 + cw * (i + 0.5);
    push(
      b,
      new THREE.BoxGeometry(cw + 0.004, 0.022, 0.32),
      i % 2 === 0 ? C.turquoise : C.cream,
      sx,
      0.38,
      0.26,
      0.22,
      0,
      0,
    );
  }
  // Support columns along the front edge of the canopy
  for (const px of [-0.30, 0.08, 0.46, 0.84, 1.24]) {
    push(b, new THREE.CylinderGeometry(0.02, 0.024, 0.26, 6), C.woodDark, px, 0.22, 0.38);
  }

  // Right wing open waiting pavilion extension
  push(b, new THREE.BoxGeometry(0.32, 0.30, 0.38), C.adobeMid, 1.18, 0.24, -0.10);
  push(b, new THREE.BoxGeometry(0.36, 0.045, 0.42), C.terracotta, 1.18, 0.41, -0.10);

  // Wooden benches, cargo crates, rolled rug & amphorae along the platform
  push(b, new THREE.BoxGeometry(0.24, 0.055, 0.09), C.woodMid, 0.04, 0.13, 0.29);
  push(b, new THREE.BoxGeometry(0.24, 0.065, 0.02), C.woodDark, 0.04, 0.18, 0.255);
  push(b, new THREE.BoxGeometry(0.11, 0.09, 0.11), C.woodLight, 1.28, 0.14, 0.24, 0, 0.18, 0);
  push(b, new THREE.BoxGeometry(0.085, 0.075, 0.085), C.woodMid, 1.25, 0.22, 0.22, 0, -0.3, 0);
  push(b, new THREE.CylinderGeometry(0.042, 0.042, 0.18, 7), C.rugRed, 1.06, 0.135, 0.28, 0, 0.25, Math.PI / 2);
  addAmphora(b, -0.34, 0.095, 0.24, 0.92, C.terracotta);
  addAmphora(b, 0.78, 0.095, 0.26, 0.78, C.terracottaDark);

  const merged = mergeGeometries(b, false);
  for (const g of b) g.dispose();
  if (!merged) throw new Error('Failed to merge sandstone_station');
  merged.computeVertexNormals();
  return merged;
}

export function createDesertStructure(kind: DesertStructureKind): {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  smokePuffs?: THREE.Mesh[];
} {
  let geo = templateCache.get(kind);
  if (!geo) {
    if (kind === 'adobe_house') geo = buildAdobeHouseGeo();
    else if (kind === 'oasis_tent') geo = buildOasisTentGeo();
    else if (kind === 'spice_market') geo = buildSpiceMarketGeo();
    else if (kind === 'wind_tower') geo = buildWindTowerGeo();
    else geo = buildSandstoneStationGeo();
    templateCache.set(kind, geo);
  }

  const group = new THREE.Group();
  const baseMesh = new THREE.Mesh(geo, opaqueMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  baseMesh.userData.sharedGeo = true;
  group.add(baseMesh);

  const windowMat = makeWindowMat();
  let smokePuffs: THREE.Mesh[] | undefined;

  if (kind === 'adobe_house') {
    addWindowMesh(group, windowMat, 0.16, 0.21, 0.295, 0.11, 0.11, 0.02);
    addWindowMesh(group, windowMat, -0.14, 0.50, 0.065, 0.10, 0.09, 0.02);
    addWindowMesh(group, windowMat, -0.365, 0.21, -0.02, 0.02, 0.10, 0.10);
    smokePuffs = addSmokePuffs(group, -0.26, 0.82, -0.22, 3);
  } else if (kind === 'oasis_tent') {
    // Hanging glowing brass lantern inside the tent + small front lantern
    addWindowMesh(group, windowMat, 0, 0.34, 0.05, 0.06, 0.075, 0.06);
    addWindowMesh(group, windowMat, 0.25, 0.135, 0.25, 0.045, 0.045, 0.045);
    smokePuffs = addSmokePuffs(group, 0.25, 0.20, 0.25, 2);
  } else if (kind === 'spice_market') {
    // Two glowing hanging market lanterns under the awning
    addWindowMesh(group, windowMat, -0.26, 0.31, 0.28, 0.045, 0.065, 0.045);
    addWindowMesh(group, windowMat, 0.26, 0.31, 0.28, 0.045, 0.065, 0.045);
    addWindowMesh(group, windowMat, 0, 0.31, -0.155, 0.14, 0.09, 0.02);
  } else if (kind === 'wind_tower') {
    // Arched glowing tower windows on all 4 sides
    addWindowMesh(group, windowMat, 0, 0.58, 0.195, 0.08, 0.11, 0.02);
    addWindowMesh(group, windowMat, 0, 0.58, -0.195, 0.08, 0.11, 0.02);
    addWindowMesh(group, windowMat, 0.195, 0.58, 0, 0.02, 0.11, 0.08);
    addWindowMesh(group, windowMat, -0.195, 0.58, 0, 0.02, 0.11, 0.08);
    addWindowMesh(group, windowMat, 0.20, 0.25, 0.285, 0.08, 0.10, 0.02);
    addWindowMesh(group, windowMat, -0.20, 0.25, 0.285, 0.08, 0.10, 0.02);
  } else {
    // sandstone_station — warm arched station windows + glowing platform lanterns
    addWindowMesh(group, windowMat, 0.08, 0.27, 0.165, 0.14, 0.13, 0.02);
    addWindowMesh(group, windowMat, 0.84, 0.27, 0.165, 0.14, 0.13, 0.02);
    addWindowMesh(group, windowMat, -0.22, 0.58, 0.055, 0.10, 0.12, 0.02);
    addWindowMesh(group, windowMat, 0.46, 0.27, -0.365, 0.20, 0.12, 0.02);
    addWindowMesh(group, windowMat, 0.08, 0.32, 0.38, 0.042, 0.058, 0.042);
    addWindowMesh(group, windowMat, 0.84, 0.32, 0.38, 0.042, 0.058, 0.042);
    smokePuffs = addSmokePuffs(group, 0.90, 0.76, -0.20, 3);
  }

  return { group, windowMat, smokePuffs };
}
