import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type DesertFloraVariant = 'oasis' | 'cactus' | 'dry_scrub';

export const DESERT_FLORA_VARIANTS: { id: DesertFloraVariant; label: string }[] = [
  { id: 'oasis', label: 'Oásis' },
  { id: 'cactus', label: 'Cactos' },
  { id: 'dry_scrub', label: 'Arbusto Seco' },
];

const C = {
  // Oasis & palm palette (from cozy desert flora sheet)
  sandLight: 0xe4c99b,
  sandWet: 0xc5a270,
  poolBed: 0x3b7d85,
  pebble: 0x8d8981,
  pebbleLight: 0xa6a199,
  palmTrunkA: 0x8a5f3e,
  palmTrunkB: 0x734d30,
  palmFrondA: 0x5f8c46,
  palmFrondB: 0x72a154,
  palmFrondTip: 0x4d7438,
  dates: 0xd89630,
  datesDark: 0xb97620,
  // Cactus & prickly pear
  cactusA: 0x5f8c4d,
  cactusB: 0x709e58,
  cactusDark: 0x4e7540,
  flowerCoral: 0xd95b43,
  flowerYellow: 0xf0be46,
  // Dry scrub, tumbleweed & sandstone rocks
  rockA: 0xc27252,
  rockB: 0xa95f42,
  scrubA: 0xc49f63,
  scrubB: 0xad864e,
  scrubLight: 0xd6b882,
};

const opaqueMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  metalness: 0.0,
  flatShading: true,
});

const oasisWaterMat = new THREE.MeshStandardMaterial({
  color: 0x4bb0bc,
  emissive: 0x16383e,
  emissiveIntensity: 0.14,
  roughness: 0.18,
  metalness: 0.06,
  transparent: true,
  opacity: 0.86,
});

const oasisFoamMat = new THREE.MeshStandardMaterial({
  color: 0xbcebf0,
  roughness: 0.4,
  transparent: true,
  opacity: 0.65,
});

interface CachedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
}

const templateCache = new Map<string, CachedPart[]>();

const _color = new THREE.Color();
const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

function colorizeAndPush(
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
  // Ensure consistent attributes for mergeGeometries
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  bucket.push(geo);
}

function addRock(
  bucket: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  r: number,
  hex: number,
  rotY = 0,
  flatY = 0.72,
): void {
  colorizeAndPush(
    bucket,
    new THREE.DodecahedronGeometry(r, 0),
    hex,
    x,
    y + r * flatY * 0.45,
    z,
    0.18,
    rotY,
    0.12,
    1.15,
    flatY,
    0.95,
  );
}

function addDryGrassTuft(
  bucket: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  scale = 1,
  rotY = 0,
  hex = C.scrubA,
): void {
  const blades = 5;
  for (let i = 0; i < blades; i++) {
    const a = rotY + (i / blades) * Math.PI * 2 + (i % 2) * 0.2;
    const h = (0.095 + (i % 2) * 0.03) * scale;
    const tilt = 0.34 + (i % 3) * 0.14;
    const dx = Math.sin(a) * Math.sin(tilt) * h * 0.5;
    const dz = Math.cos(a) * Math.sin(tilt) * h * 0.5;
    const dy = Math.cos(tilt) * h * 0.5;
    colorizeAndPush(
      bucket,
      new THREE.ConeGeometry(0.013 * scale, h, 3),
      i % 2 === 0 ? hex : C.scrubLight,
      x + dx,
      y + dy,
      z + dz,
      Math.cos(a) * tilt,
      a,
      -Math.sin(a) * tilt,
    );
  }
}

function addFlower(
  bucket: THREE.BufferGeometry[],
  x: number,
  y: number,
  z: number,
  hex: number,
  scale = 1,
): void {
  colorizeAndPush(
    bucket,
    new THREE.DodecahedronGeometry(0.026 * scale, 0),
    hex,
    x,
    y + 0.012 * scale,
    z,
    0,
    0.3,
    0,
    1.15,
    0.78,
    1.15,
  );
  colorizeAndPush(
    bucket,
    new THREE.DodecahedronGeometry(0.012 * scale, 0),
    hex === C.flowerYellow ? C.flowerCoral : C.flowerYellow,
    x,
    y + 0.022 * scale,
    z,
  );
}

/**
 * Builds one continuous, watertight curved low-poly palm trunk by lofting
 * horizontal rings directly along a smooth curve (zero gaps or tilted-block stairs).
 */
function buildCurvedPalmTrunk(
  bucket: THREE.BufferGeometry[],
  bx: number,
  by: number,
  bz: number,
  height: number,
  lx: number,
  lz: number,
  leanAmount: number,
  crownScale: number,
): { px: number; py: number; pz: number } {
  const segs = 6;
  const sides = 7;
  const positions: number[] = [];
  const colors: number[] = [];

  const ringPoint = (t: number, sIdx: number, out: THREE.Vector3): void => {
    const curve = Math.pow(t, 1.42) * leanAmount;
    const cx = bx + lx * curve;
    const cy = by + t * height;
    const cz = bz + lz * curve;
    // Slight bark notch ridge on each ring band for cozy palm texture
    const baseR = THREE.MathUtils.lerp(0.068, 0.032, t) * crownScale;
    const a = (sIdx / sides) * Math.PI * 2;
    out.set(cx + Math.cos(a) * baseR, cy, cz + Math.sin(a) * baseR);
  };

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, hex: number): void => {
    _color.setHex(hex);
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) colors.push(_color.r, _color.g, _color.b);
  };

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const bandColor = i % 2 === 0 ? C.palmTrunkA : C.palmTrunkB;
    for (let s = 0; s < sides; s++) {
      const sNext = (s + 1) % sides;
      ringPoint(t0, s, p0);
      ringPoint(t0, sNext, p1);
      ringPoint(t1, sNext, p2);
      ringPoint(t1, s, p3);
      pushTri(p0, p2, p1, bandColor);
      pushTri(p0, p3, p2, bandColor);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  bucket.push(geo);

  return {
    px: bx + lx * leanAmount,
    py: by + height,
    pz: bz + lz * leanAmount,
  };
}

/**
 * Builds one continuous, solid, V-folded arched palm frond anchored directly at (0,0,0)
 * in local space and pointing along +Z, with a drooping pointed tip and zero floating parts.
 */
function buildSinglePalmFrondGeo(
  length: number,
  maxWidth: number,
  archRise: number,
  droopEnd: number,
  topHex: number,
  edgeHex: number,
): THREE.BufferGeometry {
  const segs = 4;
  const positions: number[] = [];
  const colors: number[] = [];

  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, hex: number): void => {
    _color.setHex(hex);
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) colors.push(_color.r, _color.g, _color.b);
  };

  // Profile along t in [0..1]: width & vertical arch curve
  const midPt = (t: number): THREE.Vector3 => {
    const z = t * length;
    const y = Math.sin(t * Math.PI * 0.72) * archRise - Math.pow(t, 2.0) * droopEnd;
    return new THREE.Vector3(0, y, z);
  };
  const halfW = (t: number): number => {
    // Broad in the middle, anchored cleanly at base, sharp tip at t = 1
    return maxWidth * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.96);
  };
  const vFoldDrop = (t: number): number => halfW(t) * 0.34;
  const thickness = 0.014;

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const m0 = midPt(t0);
    const m1 = midPt(t1);
    const w0 = Math.max(0.012 * (1 - t0), halfW(t0));
    const w1 = i === segs - 1 ? 0 : halfW(t1);
    const d0 = vFoldDrop(t0);
    const d1 = i === segs - 1 ? 0 : vFoldDrop(t1);
    const th0 = thickness * (1 - t0 * 0.55);
    const th1 = thickness * (1 - t1 * 0.55);

    const l0 = new THREE.Vector3(-w0, m0.y - d0, m0.z);
    const r0 = new THREE.Vector3(w0, m0.y - d0, m0.z);
    const b0 = new THREE.Vector3(0, m0.y - th0, m0.z);
    const l1 = new THREE.Vector3(-w1, m1.y - d1, m1.z);
    const r1 = new THREE.Vector3(w1, m1.y - d1, m1.z);
    const b1 = new THREE.Vector3(0, m1.y - th1, m1.z);

    const col = i >= segs - 1 ? C.palmFrondTip : i % 2 === 0 ? topHex : edgeHex;
    // Top left & right V-folded leaf blades
    if (i === segs - 1) {
      pushTri(l0, m1, m0, col);
      pushTri(m0, m1, r0, col);
      // Solid underside closing the tip
      pushTri(l0, b0, m1, C.palmFrondTip);
      pushTri(b0, r0, m1, C.palmFrondTip);
    } else {
      pushTri(l0, l1, m0, col);
      pushTri(m0, l1, m1, col);
      pushTri(m0, m1, r0, col);
      pushTri(r0, m1, r1, col);
      // Solid underside ridge so fronds look thick from low angles & never vanish
      pushTri(l0, b0, l1, C.palmFrondTip);
      pushTri(b0, b1, l1, C.palmFrondTip);
      pushTri(b0, r0, r1, C.palmFrondTip);
      pushTri(b0, r1, b1, C.palmFrondTip);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds one graceful curved palm tree with a continuous lofted bark trunk,
 * solidly anchored arched V-folded fronds, and golden hanging date clusters.
 */
function addPalmTree(
  bucket: THREE.BufferGeometry[],
  bx: number,
  by: number,
  bz: number,
  height: number,
  leanDirX: number,
  leanDirZ: number,
  leanAmount: number,
  crownScale: number,
  frondCount: number,
  withDates: boolean,
  phase = 0,
): void {
  const norm = Math.hypot(leanDirX, leanDirZ) || 1;
  const lx = leanDirX / norm;
  const lz = leanDirZ / norm;

  const { px, py, pz } = buildCurvedPalmTrunk(
    bucket,
    bx,
    by,
    bz,
    height,
    lx,
    lz,
    leanAmount,
    crownScale,
  );

  // Crown core hub tying trunk and all fronds together cleanly
  colorizeAndPush(
    bucket,
    new THREE.DodecahedronGeometry(0.048 * crownScale, 0),
    C.palmFrondTip,
    px,
    py,
    pz,
    0,
    phase,
    0,
    1.1,
    0.85,
    1.1,
  );

  // Hanging golden date clusters tucked directly beneath the crown
  if (withDates) {
    for (let d = 0; d < 2; d++) {
      const da = phase + 0.65 + d * Math.PI * 0.9;
      const dx = Math.cos(da) * 0.052 * crownScale;
      const dz = Math.sin(da) * 0.052 * crownScale;
      colorizeAndPush(
        bucket,
        new THREE.ConeGeometry(0.032 * crownScale, 0.105 * crownScale, 5),
        d === 0 ? C.dates : C.datesDark,
        px + dx,
        py - 0.068 * crownScale,
        pz + dz,
        Math.PI,
        da,
        0,
      );
      colorizeAndPush(
        bucket,
        new THREE.DodecahedronGeometry(0.026 * crownScale, 0),
        C.dates,
        px + dx,
        py - 0.035 * crownScale,
        pz + dz,
      );
    }
  }

  // Continuous arched palm fronds radiating smoothly around the crown
  for (let f = 0; f < frondCount; f++) {
    const ry = phase + (f / frondCount) * Math.PI * 2;
    const isUpper = f % 2 === 0;
    const length = (isUpper ? 0.44 : 0.39) * crownScale;
    const maxWidth = (isUpper ? 0.082 : 0.074) * crownScale;
    const archRise = (isUpper ? 0.145 : 0.095) * crownScale;
    const droopEnd = (isUpper ? 0.165 : 0.205) * crownScale;
    const frondGeo = buildSinglePalmFrondGeo(
      length,
      maxWidth,
      archRise,
      droopEnd,
      isUpper ? C.palmFrondB : C.palmFrondA,
      isUpper ? C.palmFrondA : C.palmFrondB,
    );
    frondGeo.rotateY(ry);
    frondGeo.translate(px, py + (isUpper ? 0.012 : -0.004) * crownScale, pz);
    bucket.push(frondGeo);
  }
}

export function getDesertFloraVariantCount(variant: DesertFloraVariant): number {
  return variant === 'oasis' ? 3 : 5;
}

/**
 * Standalone graceful palm cluster for placing directly on the dry bank of a
 * desert stream/lagoon tile (no 2x1 sandy pool required).
 * Local +Z faces toward the water so palms lean gently out over the pond.
 */
export function createBankPalmMesh(pair: boolean, seed = 0): THREE.Group {
  const key = `bank_palm_${pair ? 'pair' : 'single'}_${Math.abs(seed) % 3}`;
  let parts = templateCache.get(key);
  if (!parts) {
    const opaque: THREE.BufferGeometry[] = [];
    const sVar = Math.abs(seed) % 3;
    const hBase = 0.72 + sVar * 0.06;
    if (pair) {
      addPalmTree(opaque, -0.055, 0, -0.02, hBase, -0.08, 0.28, 0.16, 0.78, 7, true, sVar * 0.7);
      addPalmTree(opaque, 0.075, 0, 0.015, hBase * 0.68, 0.18, 0.22, 0.12, 0.6, 6, false, 1.3 + sVar * 0.4);
      addRock(opaque, 0.015, 0, -0.055, 0.042, C.pebble, 0.4, 0.62);
      addDryGrassTuft(opaque, -0.085, 0, 0.04, 0.62, 0.9, C.scrubA);
    } else {
      addPalmTree(opaque, 0, 0, 0, hBase * 0.92, (sVar - 1) * 0.06, 0.28, 0.14, 0.72, 6, sVar !== 1, sVar * 0.9);
      addRock(opaque, 0.055, 0, -0.03, 0.034, C.pebbleLight, 1.1, 0.6);
    }
    const merged = mergeGeometries(opaque, false);
    for (const g of opaque) g.dispose();
    parts = [];
    if (merged) {
      merged.computeVertexNormals();
      parts.push({
        geometry: merged,
        material: opaqueMat,
        castShadow: true,
        receiveShadow: true,
      });
    }
    templateCache.set(key, parts);
  }
  const group = new THREE.Group();
  for (const p of parts) {
    const mesh = new THREE.Mesh(p.geometry, p.material);
    mesh.castShadow = p.castShadow;
    mesh.receiveShadow = p.receiveShadow;
    mesh.userData.sharedGeo = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Compact single cactus (saguaro or prickly pear) for placing on a dry stream/lagoon bank.
 */
export function createBankCactusMesh(seed = 0): THREE.Group {
  const sVar = Math.abs(seed) % 3;
  const key = `bank_cactus_${sVar}`;
  let parts = templateCache.get(key);
  if (!parts) {
    const opaque: THREE.BufferGeometry[] = [];
    if (sVar === 0) {
      addSaguaro(opaque, 0, 0, 0.78, 0.25);
      addRock(opaque, 0.065, 0, -0.035, 0.032, C.pebble, 0.5, 0.62);
    } else if (sVar === 1) {
      addPricklyPear(opaque, 0, 0, 0.86, -0.35);
      addRock(opaque, -0.065, 0, 0.035, 0.030, C.pebbleLight, 1.3, 0.6);
    } else {
      addSaguaro(opaque, 0, 0, 0.66, -0.6);
      addDryGrassTuft(opaque, 0.055, 0, 0.04, 0.68, 0.9, C.scrubA);
    }
    const merged = mergeGeometries(opaque, false);
    for (const g of opaque) g.dispose();
    parts = [];
    if (merged) {
      merged.computeVertexNormals();
      parts.push({
        geometry: merged,
        material: opaqueMat,
        castShadow: true,
        receiveShadow: true,
      });
    }
    templateCache.set(key, parts);
  }
  const group = new THREE.Group();
  for (const p of parts) {
    const mesh = new THREE.Mesh(p.geometry, p.material);
    mesh.castShadow = p.castShadow;
    mesh.receiveShadow = p.receiveShadow;
    mesh.userData.sharedGeo = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Compact single dry scrub bush or tumbleweed for placing on a dry stream/lagoon bank.
 */
export function createBankDryScrubMesh(seed = 0): THREE.Group {
  const sVar = Math.abs(seed) % 3;
  const key = `bank_dry_scrub_${sVar}`;
  let parts = templateCache.get(key);
  if (!parts) {
    const opaque: THREE.BufferGeometry[] = [];
    if (sVar === 0) {
      addDryScrubBush(opaque, 0, 0, 0.72, 0.3);
      addRock(opaque, 0.06, 0, 0.03, 0.028, C.pebble, 0.8, 0.6);
    } else if (sVar === 1) {
      addTumbleweed(opaque, 0, 0, 0.09, 0.6);
      addDryGrassTuft(opaque, -0.055, 0, 0.03, 0.65, 1.4, C.scrubLight);
    } else {
      addDryScrubBush(opaque, -0.015, 0, 0.62, 1.4);
      addDryGrassTuft(opaque, 0.05, 0, -0.025, 0.72, 0.5, C.scrubB);
    }
    const merged = mergeGeometries(opaque, false);
    for (const g of opaque) g.dispose();
    parts = [];
    if (merged) {
      merged.computeVertexNormals();
      parts.push({
        geometry: merged,
        material: opaqueMat,
        castShadow: true,
        receiveShadow: true,
      });
    }
    templateCache.set(key, parts);
  }
  const group = new THREE.Group();
  for (const p of parts) {
    const mesh = new THREE.Mesh(p.geometry, p.material);
    mesh.castShadow = p.castShadow;
    mesh.receiveShadow = p.receiveShadow;
    mesh.userData.sharedGeo = true;
    group.add(mesh);
  }
  return group;
}

/**
 * 2x1 exclusive Oasis template (anchor at x=0, partner at x=+1, matching train_station).
 * 3 distinct layouts:
 * - 0: Classic kidney pool with twin left palms + right curving palm + young rear palm
 * - 1: Mirrored/shifted lagoon with twin tall right palms arching left + stout left palm + extra stones
 * - 2: Double-lobed pool with central stepping stones + arched left/right palm canopy + small prickly pear accent
 */
function buildOasisTemplate(styleIdx: number): CachedPart[] {
  const opaque: THREE.BufferGeometry[] = [];

  // Sandy mound/rim across the 2x1 footprint (rounded organic shape with slight height)
  const rimShape = new THREE.Shape();
  rimShape.moveTo(-0.44, -0.26);
  rimShape.quadraticCurveTo(-0.44, -0.45, -0.18, -0.45);
  rimShape.quadraticCurveTo(0.45, -0.46, 0.92, -0.44);
  rimShape.quadraticCurveTo(1.44, -0.42, 1.44, -0.12);
  rimShape.quadraticCurveTo(1.45, 0.34, 1.15, 0.44);
  rimShape.quadraticCurveTo(0.55, 0.47, 0.02, 0.44);
  rimShape.quadraticCurveTo(-0.44, 0.41, -0.44, 0.14);
  rimShape.closePath();

  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.018,
    bevelSegments: 1,
    curveSegments: 8,
  });
  rimGeo.rotateX(Math.PI / 2);
  rimGeo.translate(0, 0.026, 0);
  colorizeAndPush(opaque, rimGeo, C.sandLight);

  // Curved pool cutout tailored per variation
  const makePoolShape = (pad: number): THREE.Shape => {
    const s = new THREE.Shape();
    if (styleIdx === 1) {
      // Shifted left lagoon with rounded eastern bay
      s.moveTo(-0.18 - pad, 0.02);
      s.quadraticCurveTo(-0.16 - pad, -0.32 - pad, 0.28, -0.30 - pad);
      s.quadraticCurveTo(0.76 + pad, -0.28 - pad, 0.88 + pad, 0.0);
      s.quadraticCurveTo(0.90 + pad, 0.30 + pad, 0.50, 0.34 + pad);
      s.quadraticCurveTo(0.08, 0.34 + pad, -0.12 - pad, 0.20 + pad);
      s.quadraticCurveTo(-0.22 - pad, 0.12, -0.18 - pad, 0.02);
    } else if (styleIdx === 2) {
      // Sculpted hourglass / double-lobed pool spanning center
      s.moveTo(-0.04 - pad, 0.0);
      s.quadraticCurveTo(-0.02 - pad, -0.32 - pad, 0.28, -0.28 - pad);
      s.quadraticCurveTo(0.50, -0.14 - pad, 0.72, -0.28 - pad);
      s.quadraticCurveTo(1.06 + pad, -0.30 - pad, 1.08 + pad, 0.02);
      s.quadraticCurveTo(1.06 + pad, 0.32 + pad, 0.72, 0.30 + pad);
      s.quadraticCurveTo(0.50, 0.16 + pad, 0.28, 0.30 + pad);
      s.quadraticCurveTo(-0.04 - pad, 0.30 + pad, -0.04 - pad, 0.0);
    } else {
      // Classic kidney pool spanning center-right
      s.moveTo(0.14 - pad, -0.02);
      s.quadraticCurveTo(0.16 - pad, -0.32 - pad, 0.56, -0.30 - pad);
      s.quadraticCurveTo(0.96 + pad, -0.28 - pad, 1.14 + pad, -0.02);
      s.quadraticCurveTo(1.18 + pad, 0.28 + pad, 0.80, 0.32 + pad);
      s.quadraticCurveTo(0.42, 0.34 + pad, 0.22 - pad, 0.18 + pad);
      s.quadraticCurveTo(0.10 - pad, 0.10, 0.14 - pad, -0.02);
    }
    s.closePath();
    return s;
  };

  // Wet sand inner bank ring
  const wetGeo = new THREE.ShapeGeometry(makePoolShape(0.065), 10);
  wetGeo.rotateX(-Math.PI / 2);
  wetGeo.translate(0, 0.036, 0);
  colorizeAndPush(opaque, wetGeo, C.sandWet);

  // Deep teal pool bed (sits slightly below translucent turquoise water)
  const bedGeo = new THREE.ShapeGeometry(makePoolShape(-0.02), 10);
  bedGeo.rotateX(-Math.PI / 2);
  bedGeo.translate(0, 0.038, 0);
  colorizeAndPush(opaque, bedGeo, C.poolBed);

  // Translucent glossy turquoise water surface
  const waterGeo = new THREE.ShapeGeometry(makePoolShape(0.0), 10);
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(0, 0.056, 0);
  waterGeo.computeVertexNormals();

  // Subtle shoreline foam highlight
  const foamGeo = new THREE.ShapeGeometry(makePoolShape(-0.14), 8);
  foamGeo.rotateX(-Math.PI / 2);
  foamGeo.translate(styleIdx === 1 ? -0.04 : 0.04, 0.058, -0.02);
  foamGeo.computeVertexNormals();

  if (styleIdx === 1) {
    const pebbles: [number, number, number, number][] = [
      [-0.16, -0.14, 0.052, C.pebble],
      [-0.08, 0.22, 0.058, C.pebbleLight],
      [0.24, 0.32, 0.048, C.pebble],
      [0.64, 0.30, 0.054, C.pebbleLight],
      [0.86, 0.06, 0.056, C.pebble],
      [0.72, -0.26, 0.046, C.pebbleLight],
      [0.34, -0.32, 0.042, C.pebble],
    ];
    for (let i = 0; i < pebbles.length; i++) {
      addRock(opaque, pebbles[i][0], 0.032, pebbles[i][1], pebbles[i][2], pebbles[i][3], i * 0.8, 0.56);
    }
    addRock(opaque, 1.18, 0.028, 0.22, 0.092, C.rockA, 0.5, 0.74);
    addRock(opaque, 1.08, 0.028, -0.24, 0.072, C.rockB, 1.4, 0.68);
    addRock(opaque, -0.28, 0.028, -0.18, 0.076, C.rockA, 2.3, 0.7);
    addDryGrassTuft(opaque, 1.02, 0.032, 0.14, 1.1, 0.5);
    addDryGrassTuft(opaque, 0.96, 0.032, -0.16, 0.92, 1.8);
    addDryGrassTuft(opaque, -0.24, 0.032, 0.16, 0.95, 0.2);

    // Twin tall palms on right bank leaning left over the lagoon + stout left palm
    addPalmTree(opaque, 1.14, 0.028, -0.02, 0.82, -0.9, 0.12, 0.24, 1.06, 7, true, 0.6);
    addPalmTree(opaque, 1.06, 0.028, 0.10, 0.58, -0.78, -0.45, 0.19, 0.86, 6, true, 1.9);
    addPalmTree(opaque, -0.24, 0.028, -0.04, 0.62, 0.85, 0.25, 0.18, 0.92, 6, true, 2.6);
    addDryGrassTuft(opaque, 0.48, 0.032, -0.34, 0.88, 1.1);
  } else if (styleIdx === 2) {
    // Stepping stones across the narrow center waist
    addRock(opaque, 0.46, 0.034, -0.03, 0.064, C.pebbleLight, 0.2, 0.46);
    addRock(opaque, 0.56, 0.034, 0.05, 0.056, C.pebble, 1.4, 0.44);
    const pebbles: [number, number, number, number][] = [
      [-0.02, 0.22, 0.048, C.pebble],
      [0.26, -0.28, 0.046, C.pebbleLight],
      [0.74, -0.28, 0.052, C.pebble],
      [1.06, -0.14, 0.054, C.pebbleLight],
      [0.98, 0.24, 0.048, C.pebble],
      [0.24, 0.30, 0.046, C.pebbleLight],
    ];
    for (let i = 0; i < pebbles.length; i++) {
      addRock(opaque, pebbles[i][0], 0.032, pebbles[i][1], pebbles[i][2], pebbles[i][3], i * 1.1, 0.56);
    }
    addRock(opaque, -0.28, 0.028, 0.2, 0.086, C.rockA, 0.9, 0.72);
    addRock(opaque, 1.28, 0.028, -0.2, 0.082, C.rockB, 1.8, 0.7);
    // Tiny flowering prickly pear accent on bottom-right corner bank
    addPricklyPear(opaque, 1.26, 0.20, 0.62, -0.5);
    addDryGrassTuft(opaque, -0.16, 0.032, -0.24, 0.95, 0.7);
    addDryGrassTuft(opaque, 0.50, 0.032, -0.24, 0.85, 2.0);
    addDryGrassTuft(opaque, 1.14, 0.032, 0.06, 0.92, 1.3);

    // Symmetrical framing arch: tall left palm & tall right palm curving toward each other
    addPalmTree(opaque, -0.22, 0.028, -0.04, 0.76, 0.92, 0.14, 0.24, 1.0, 7, true, 0.4);
    addPalmTree(opaque, 1.22, 0.028, -0.02, 0.72, -0.92, 0.18, 0.22, 0.98, 7, true, 1.5);
    addPalmTree(opaque, 0.52, 0.028, -0.34, 0.48, 0.1, 0.9, 0.14, 0.74, 6, false, 2.8);
  } else {
    // Classic layout (styleIdx === 0)
    const pebbles: [number, number, number, number][] = [
      [0.14, 0.16, 0.058, C.pebble],
      [0.24, 0.26, 0.046, C.pebbleLight],
      [0.44, 0.33, 0.042, C.pebble],
      [0.64, -0.32, 0.052, C.pebbleLight],
      [0.92, -0.27, 0.062, C.pebble],
      [1.14, 0.04, 0.054, C.pebbleLight],
      [0.96, 0.29, 0.048, C.pebble],
      [0.26, -0.24, 0.044, C.pebble],
    ];
    for (let i = 0; i < pebbles.length; i++) {
      const [px, pz, r, col] = pebbles[i];
      addRock(opaque, px, 0.032, pz, r, col, i * 0.9, 0.56);
    }
    addRock(opaque, -0.28, 0.028, 0.22, 0.088, C.rockA, 0.4, 0.72);
    addRock(opaque, -0.18, 0.028, -0.26, 0.072, C.rockB, 1.2, 0.68);
    addRock(opaque, 1.28, 0.028, -0.22, 0.082, C.rockA, 2.1, 0.7);
    addRock(opaque, 1.24, 0.028, 0.24, 0.064, C.rockB, 0.8, 0.65);
    addDryGrassTuft(opaque, -0.06, 0.032, 0.14, 1.1, 0.2);
    addDryGrassTuft(opaque, -0.18, 0.032, 0.04, 0.85, 1.1);
    addDryGrassTuft(opaque, 0.06, 0.032, -0.24, 0.9, 0.7);
    addDryGrassTuft(opaque, 1.22, 0.032, 0.08, 1.0, 2.2);
    addDryGrassTuft(opaque, 1.08, 0.032, -0.28, 0.85, 1.5);

    addPalmTree(opaque, -0.10, 0.028, -0.04, 0.78, 0.88, 0.16, 0.22, 1.04, 7, true, 0.2);
    addPalmTree(opaque, -0.04, 0.028, 0.06, 0.56, 0.75, 0.55, 0.20, 0.86, 6, true, 1.05);
    addPalmTree(opaque, 1.24, 0.028, -0.06, 0.64, -0.82, 0.28, 0.18, 0.92, 6, true, 2.3);
    addPalmTree(opaque, 0.42, 0.028, -0.34, 0.44, 0.22, 0.92, 0.14, 0.72, 6, false, 0.75);
  }

  const mergedOpaque = mergeGeometries(opaque, false);
  for (const g of opaque) g.dispose();
  if (!mergedOpaque) return [];
  mergedOpaque.computeVertexNormals();

  return [
    { geometry: mergedOpaque, material: opaqueMat, castShadow: true, receiveShadow: true },
    { geometry: waterGeo, material: oasisWaterMat, castShadow: false, receiveShadow: true },
    { geometry: foamGeo, material: oasisFoamMat, castShadow: false, receiveShadow: false },
  ];
}

function addSaguaro(
  bucket: THREE.BufferGeometry[],
  x: number,
  z: number,
  scale = 1,
  rotY = 0,
): void {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const tx = (lx: number, lz: number) => x + lx * cos - lz * sin;
  const tz = (lx: number, lz: number) => z + lx * sin + lz * cos;

  const h = 0.58 * scale;
  const r = 0.068 * scale;
  // Main ribbed octagonal column
  colorizeAndPush(bucket, new THREE.CylinderGeometry(r * 0.94, r * 1.02, h, 8), C.cactusA, x, h * 0.5, z, 0, rotY, 0);
  // Vertical subtle rib strips for authentic Saguaro silhouette
  for (let i = 0; i < 4; i++) {
    const a = rotY + (i / 4) * Math.PI;
    colorizeAndPush(
      bucket,
      new THREE.BoxGeometry(r * 0.34, h * 0.92, r * 2.02),
      C.cactusB,
      x,
      h * 0.49,
      z,
      0,
      a,
      0,
    );
  }
  // Rounded crown cap
  colorizeAndPush(bucket, new THREE.SphereGeometry(r * 0.95, 7, 5), C.cactusA, x, h, z, 0, rotY, 0, 1, 0.85, 1);
  addFlower(bucket, x + Math.cos(rotY) * 0.015, h + r * 0.62, z, C.flowerCoral, 0.85 * scale);

  // Left high arm (elbow + vertical limb)
  const la = -1;
  const lOut = r * 1.95;
  const lElbowY = h * 0.48;
  const lLimbH = h * 0.36;
  const lArmR = r * 0.72;
  colorizeAndPush(
    bucket,
    new THREE.CylinderGeometry(lArmR, lArmR * 1.04, lOut, 7),
    C.cactusDark,
    tx(la * lOut * 0.52, 0),
    lElbowY,
    tz(la * lOut * 0.52, 0),
    0,
    rotY,
    Math.PI / 2,
  );
  colorizeAndPush(
    bucket,
    new THREE.SphereGeometry(lArmR * 1.02, 6, 4),
    C.cactusDark,
    tx(la * lOut, 0),
    lElbowY,
    tz(la * lOut, 0),
  );
  colorizeAndPush(
    bucket,
    new THREE.CylinderGeometry(lArmR * 0.92, lArmR, lLimbH, 7),
    C.cactusB,
    tx(la * lOut, 0),
    lElbowY + lLimbH * 0.5,
    tz(la * lOut, 0),
    0,
    rotY,
    0,
  );
  colorizeAndPush(
    bucket,
    new THREE.SphereGeometry(lArmR * 0.92, 6, 4),
    C.cactusB,
    tx(la * lOut, 0),
    lElbowY + lLimbH,
    tz(la * lOut, 0),
    0,
    rotY,
    0,
    1,
    0.85,
    1,
  );
  addFlower(bucket, tx(la * lOut, 0), lElbowY + lLimbH + lArmR * 0.65, tz(la * lOut, 0), C.flowerCoral, 0.78 * scale);

  // Right lower arm
  const ra = 1;
  const rOut = r * 1.85;
  const rElbowY = h * 0.34;
  const rLimbH = h * 0.28;
  const rArmR = r * 0.68;
  colorizeAndPush(
    bucket,
    new THREE.CylinderGeometry(rArmR, rArmR * 1.04, rOut, 7),
    C.cactusDark,
    tx(ra * rOut * 0.52, 0),
    rElbowY,
    tz(ra * rOut * 0.52, 0),
    0,
    rotY,
    Math.PI / 2,
  );
  colorizeAndPush(
    bucket,
    new THREE.SphereGeometry(rArmR * 1.02, 6, 4),
    C.cactusDark,
    tx(ra * rOut, 0),
    rElbowY,
    tz(ra * rOut, 0),
  );
  colorizeAndPush(
    bucket,
    new THREE.CylinderGeometry(rArmR * 0.92, rArmR, rLimbH, 7),
    C.cactusA,
    tx(ra * rOut, 0),
    rElbowY + rLimbH * 0.5,
    tz(ra * rOut, 0),
    0,
    rotY,
    0,
  );
  colorizeAndPush(
    bucket,
    new THREE.SphereGeometry(rArmR * 0.92, 6, 4),
    C.cactusA,
    tx(ra * rOut, 0),
    rElbowY + rLimbH,
    tz(ra * rOut, 0),
    0,
    rotY,
    0,
    1,
    0.85,
    1,
  );
  addFlower(bucket, tx(ra * rOut, 0), rElbowY + rLimbH + rArmR * 0.65, tz(ra * rOut, 0), C.flowerCoral, 0.72 * scale);
}

function addPricklyPear(
  bucket: THREE.BufferGeometry[],
  x: number,
  z: number,
  scale = 1,
  rotY = 0,
): void {
  const pad = (
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    r: number,
    hex: number,
  ) => {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const wx = x + lx * cos - lz * sin;
    const wz = z + lx * sin + lz * cos;
    colorizeAndPush(
      bucket,
      new THREE.CylinderGeometry(r, r * 0.88, 0.036 * scale, 7),
      hex,
      wx,
      ly * scale,
      wz,
      Math.PI / 2 + rx,
      rotY + ry,
      rz,
      1.05,
      1.0,
      1.22,
    );
  };

  // Base chunky pads
  pad(0, 0.085, 0, 0, 0.15, 0.08, 0.082 * scale, C.cactusA);
  pad(0.08, 0.072, 0.04, 0.12, -0.55, -0.35, 0.068 * scale, C.cactusDark);
  pad(-0.075, 0.075, -0.02, -0.1, 0.5, 0.32, 0.066 * scale, C.cactusB);
  // Upper branching pads
  pad(-0.055, 0.21, 0.015, 0.05, 0.22, 0.42, 0.062 * scale, C.cactusB);
  pad(0.068, 0.20, -0.01, -0.06, -0.35, -0.4, 0.060 * scale, C.cactusA);
  pad(0.145, 0.155, 0.05, 0.16, -0.5, -0.78, 0.050 * scale, C.cactusB);
  pad(-0.135, 0.15, -0.04, -0.14, 0.55, 0.72, 0.048 * scale, C.cactusA);

  // Golden-yellow & coral prickly pear blossoms
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const fl = (lx: number, ly: number, lz: number, hex: number, fs = 0.78) => {
    addFlower(bucket, x + lx * cos - lz * sin, ly * scale, z + lx * sin + lz * cos, hex, fs * scale);
  };
  fl(-0.075, 0.28, 0.015, C.flowerYellow, 0.78);
  fl(0.085, 0.268, -0.01, C.flowerYellow, 0.72);
  fl(0.175, 0.195, 0.05, C.flowerCoral, 0.65);
  fl(-0.155, 0.19, -0.04, C.flowerYellow, 0.62);
}

function buildCactusTemplate(styleIdx: number): CachedPart[] {
  const opaque: THREE.BufferGeometry[] = [];
  if (styleIdx === 0) {
    addSaguaro(opaque, -0.14, -0.08, 1.0, 0.25);
    addPricklyPear(opaque, 0.18, 0.14, 0.96, -0.4);
    addRock(opaque, -0.24, 0, 0.22, 0.068, C.rockA, 0.5);
    addRock(opaque, 0.22, 0, -0.22, 0.056, C.rockB, 1.7);
    addDryGrassTuft(opaque, -0.26, 0, 0.06, 0.95, 0.3);
    addDryGrassTuft(opaque, 0.04, 0, 0.24, 0.8, 1.2);
  } else if (styleIdx === 1) {
    addSaguaro(opaque, 0.12, -0.1, 0.92, -0.55);
    addPricklyPear(opaque, -0.17, 0.12, 1.04, 0.35);
    addRock(opaque, 0.24, 0, 0.2, 0.072, C.rockA, 0.9);
    addRock(opaque, -0.2, 0, -0.22, 0.052, C.rockB, 2.2);
    addDryGrassTuft(opaque, 0.22, 0, 0.04, 0.9, 1.9);
    addDryGrassTuft(opaque, -0.02, 0, 0.26, 0.78, 0.6);
  } else if (styleIdx === 2) {
    addSaguaro(opaque, -0.04, -0.04, 1.06, 0.85);
    addPricklyPear(opaque, 0.22, 0.16, 0.78, -0.9);
    addPricklyPear(opaque, -0.22, 0.18, 0.72, 0.5);
    addRock(opaque, 0.22, 0, -0.2, 0.066, C.rockA, 1.3);
    addDryGrassTuft(opaque, -0.24, 0, -0.12, 0.92, 0.1);
  } else if (styleIdx === 3) {
    // Prickly pear garden (no Saguaro)
    addPricklyPear(opaque, -0.14, -0.06, 1.12, 0.15);
    addPricklyPear(opaque, 0.16, 0.12, 0.96, -0.7);
    addPricklyPear(opaque, 0.12, -0.20, 0.72, 1.1);
    addRock(opaque, -0.22, 0, 0.20, 0.082, C.rockA, 0.4);
    addRock(opaque, -0.04, 0, 0.24, 0.048, C.rockB, 1.6);
    addDryGrassTuft(opaque, 0.26, 0, -0.04, 0.9, 0.8);
  } else {
    // Twin Saguaros (tall + young)
    addSaguaro(opaque, -0.15, -0.06, 1.08, 0.15);
    addSaguaro(opaque, 0.16, 0.06, 0.66, -1.05);
    addPricklyPear(opaque, -0.02, 0.20, 0.68, 0.45);
    addRock(opaque, 0.20, 0, -0.22, 0.072, C.rockA, 1.9);
    addRock(opaque, -0.24, 0, -0.20, 0.050, C.rockB, 0.3);
    addDryGrassTuft(opaque, -0.26, 0, 0.12, 0.88, 1.4);
  }

  const merged = mergeGeometries(opaque, false);
  for (const g of opaque) g.dispose();
  if (!merged) return [];
  merged.computeVertexNormals();
  return [{ geometry: merged, material: opaqueMat, castShadow: true, receiveShadow: true }];
}

function addDryScrubBush(
  bucket: THREE.BufferGeometry[],
  x: number,
  z: number,
  scale = 1,
  rotY = 0,
): void {
  const rings = [
    { count: 7, h: 0.27, tilt: 0.26, col: C.scrubLight },
    { count: 8, h: 0.22, tilt: 0.56, col: C.scrubA },
    { count: 6, h: 0.16, tilt: 0.84, col: C.scrubB },
  ];
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let i = 0; i < ring.count; i++) {
      const a = rotY + r * 0.5 + (i / ring.count) * Math.PI * 2;
      const h = ring.h * scale * (0.88 + (i % 3) * 0.1);
      const t = ring.tilt + (i % 2) * 0.08;
      const dx = Math.sin(a) * Math.sin(t) * h * 0.48;
      const dz = Math.cos(a) * Math.sin(t) * h * 0.48;
      const dy = Math.cos(t) * h * 0.48;
      colorizeAndPush(
        bucket,
        new THREE.ConeGeometry(0.021 * scale, h, 3),
        ring.col,
        x + dx,
        dy,
        z + dz,
        Math.cos(a) * t,
        a,
        -Math.sin(a) * t,
      );
    }
  }
}

function addTumbleweed(
  bucket: THREE.BufferGeometry[],
  x: number,
  z: number,
  r = 0.115,
  rotY = 0,
): void {
  const y = r * 0.92;
  const ringAngles: [number, number, number, number][] = [
    [0.15, rotY + 0.0, 0.05, C.scrubLight],
    [0.85, rotY + 0.7, 0.35, C.scrubA],
    [1.45, rotY + 1.3, 0.95, C.scrubB],
    [0.55, rotY + 2.1, 1.25, C.scrubA],
    [1.95, rotY + 0.4, 2.05, C.scrubLight],
    [1.15, rotY + 2.7, 0.65, C.scrubB],
  ];
  for (let i = 0; i < ringAngles.length; i++) {
    const [rx, ry, rz, col] = ringAngles[i];
    const rr = r * (0.82 + (i % 3) * 0.12);
    colorizeAndPush(
      bucket,
      new THREE.TorusGeometry(rr, r * 0.085, 4, 9),
      col,
      x,
      y,
      z,
      rx,
      ry,
      rz,
    );
  }
  // Tiny inner twig cross
  colorizeAndPush(
    bucket,
    new THREE.TorusGeometry(r * 0.56, r * 0.07, 4, 7),
    C.scrubB,
    x,
    y,
    z,
    0.4,
    rotY + 1.1,
    1.2,
  );
}

function buildDryScrubTemplate(styleIdx: number): CachedPart[] {
  const opaque: THREE.BufferGeometry[] = [];
  if (styleIdx === 0) {
    addDryScrubBush(opaque, -0.14, -0.1, 1.0, 0.3);
    addTumbleweed(opaque, 0.18, 0.08, 0.115, 0.4);
    addDryGrassTuft(opaque, -0.02, 0, 0.22, 1.1, 0.8, C.scrubB);
    addDryGrassTuft(opaque, -0.28, 0, 0.08, 0.85, 1.6);
    addRock(opaque, 0.06, 0, -0.14, 0.078, C.rockA, 0.6);
    addRock(opaque, -0.22, 0, 0.22, 0.056, C.rockB, 1.5);
    addRock(opaque, 0.22, 0, -0.22, 0.042, C.rockA, 0.2);
  } else if (styleIdx === 1) {
    addDryScrubBush(opaque, 0.14, -0.12, 0.94, 1.1);
    addTumbleweed(opaque, -0.16, 0.1, 0.108, 1.3);
    addDryGrassTuft(opaque, 0.06, 0, 0.22, 1.05, 0.2, C.scrubLight);
    addRock(opaque, -0.12, 0, -0.18, 0.082, C.rockA, 2.0);
    addRock(opaque, 0.24, 0, 0.16, 0.052, C.rockB, 0.7);
  } else if (styleIdx === 2) {
    addDryScrubBush(opaque, -0.02, -0.12, 1.08, 2.1);
    addTumbleweed(opaque, 0.2, 0.14, 0.095, 0.9);
    addTumbleweed(opaque, -0.2, 0.16, 0.082, 2.2);
    addRock(opaque, 0.2, 0, -0.18, 0.068, C.rockA, 0.4);
    addRock(opaque, -0.24, 0, -0.1, 0.054, C.rockB, 1.1);
    addDryGrassTuft(opaque, 0, 0, 0.24, 0.95, 1.0);
  } else if (styleIdx === 3) {
    // Tumbleweed trio tucked around warm sandstone boulders
    addTumbleweed(opaque, -0.16, 0.12, 0.124, 0.2);
    addTumbleweed(opaque, 0.18, 0.10, 0.096, 1.5);
    addTumbleweed(opaque, 0.02, -0.18, 0.084, 2.6);
    addRock(opaque, -0.14, 0, -0.16, 0.086, C.rockA, 0.8, 0.82);
    addRock(opaque, 0.20, 0, -0.16, 0.062, C.rockB, 1.9, 0.7);
    addDryGrassTuft(opaque, -0.02, 0, 0.22, 1.0, 0.4, C.scrubLight);
    addDryGrassTuft(opaque, 0.24, 0, 0.22, 0.82, 1.3);
  } else {
    // Sandstone rock outcrop flanked by twin feathery scrub bushes
    addRock(opaque, -0.04, 0, -0.06, 0.112, C.rockA, 0.5, 0.86);
    addRock(opaque, 0.10, 0, -0.12, 0.078, C.rockB, 1.6, 0.78);
    addRock(opaque, -0.16, 0, 0.04, 0.062, C.rockB, 2.2, 0.72);
    addDryScrubBush(opaque, 0.20, 0.12, 0.86, 0.7);
    addDryScrubBush(opaque, -0.22, -0.14, 0.80, 1.8);
    addDryGrassTuft(opaque, -0.14, 0, 0.22, 1.05, 0.9, C.scrubA);
    addDryGrassTuft(opaque, 0.08, 0, 0.24, 0.85, 2.1, C.scrubLight);
  }

  const merged = mergeGeometries(opaque, false);
  for (const g of opaque) g.dispose();
  if (!merged) return [];
  merged.computeVertexNormals();
  return [{ geometry: merged, material: opaqueMat, castShadow: true, receiveShadow: true }];
}

/**
 * Creates a cached low-draw-call desert flora mesh (`oasis` is 2x1 tiles, `cactus` & `dry_scrub` are 1x1).
 * Meshes are flagged `userData.sharedGeo = true` so disposal never breaks cached templates.
 */
export function createDesertFloraMesh(variant: DesertFloraVariant, seed = 0): THREE.Group {
  const count = getDesertFloraVariantCount(variant);
  const styleIdx = ((Math.abs(Math.floor(seed)) % count) + count) % count;
  const cacheKey = `${variant}:${styleIdx}`;
  let template = templateCache.get(cacheKey);
  if (!template) {
    if (variant === 'oasis') {
      template = buildOasisTemplate(styleIdx);
    } else if (variant === 'cactus') {
      template = buildCactusTemplate(styleIdx);
    } else {
      template = buildDryScrubTemplate(styleIdx);
    }
    templateCache.set(cacheKey, template);
  }

  const group = new THREE.Group();
  for (const part of template) {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = part.receiveShadow;
    mesh.userData.sharedGeo = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Generates real 3D thumbnail data URLs for the desert flora selector buttons.
 * Uses a single temporary offscreen renderer and disposes it immediately after.
 */
export function generateDesertFloraThumbnails(size = 88): Record<DesertFloraVariant, string> {
  const result = {} as Record<DesertFloraVariant, string>;
  const offRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  offRenderer.setPixelRatio(1);
  offRenderer.setSize(size, size);
  offRenderer.outputColorSpace = THREE.SRGBColorSpace;
  offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  offRenderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0xb89668, 1.38));
  const dir = new THREE.DirectionalLight(0xfff2dc, 1.48);
  dir.position.set(2.4, 3.8, 2.6);
  scene.add(dir);

  const sandMat = new THREE.MeshStandardMaterial({
    color: 0xe3c797,
    roughness: 0.92,
    flatShading: true,
  });

  for (const { id } of DESERT_FLORA_VARIANTS) {
    const model = createDesertFloraMesh(id, 0);
    let cam: THREE.OrthographicCamera;
    let baseGeo: THREE.BufferGeometry;

    if (id === 'oasis') {
      baseGeo = new THREE.BoxGeometry(1.94, 0.08, 0.94);
      const base = new THREE.Mesh(baseGeo, sandMat);
      base.position.set(0.5, -0.04, 0);
      model.add(base);
      cam = new THREE.OrthographicCamera(-1.12, 1.12, 1.12, -1.12, 0.1, 12);
      cam.position.set(3.2, 2.55, 3.2);
      cam.lookAt(0.5, 0.28, 0);
    } else {
      baseGeo = new THREE.CylinderGeometry(0.42, 0.44, 0.06, 8);
      const base = new THREE.Mesh(baseGeo, sandMat);
      base.position.y = -0.03;
      model.add(base);
      cam = new THREE.OrthographicCamera(-0.56, 0.56, 0.56, -0.56, 0.1, 10);
      cam.position.set(2.1, 1.45, 2.1);
      cam.lookAt(0, id === 'cactus' ? 0.29 : 0.14, 0);
    }

    scene.add(model);
    offRenderer.render(scene, cam);
    result[id] = offRenderer.domElement.toDataURL('image/png');
    scene.remove(model);
    baseGeo.dispose();
  }

  sandMat.dispose();
  offRenderer.dispose();
  return result;
}
