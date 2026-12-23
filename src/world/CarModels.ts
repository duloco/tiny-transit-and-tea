import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type VintageCarKind = 'sedan' | 'truck' | 'roadster';

const CAR_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.72,
  metalness: 0.08,
  flatShading: true,
});

const HEADLIGHT_MAT = new THREE.MeshStandardMaterial({
  color: 0xfff0c2,
  emissive: 0xffc864,
  emissiveIntensity: 0.45,
  roughness: 0.3,
  flatShading: true,
});

const TAILLIGHT_MAT = new THREE.MeshStandardMaterial({
  color: 0xd84638,
  emissive: 0xe63b2e,
  emissiveIntensity: 0.35,
  roughness: 0.4,
  flatShading: true,
});

interface CachedCarGeos {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
}

const templateCache = new Map<string, CachedCarGeos>();

const COL = {
  rubber: 0x2d2c2e,
  spoke: 0xc9b48a,
  fender: 0x2f3136,
  brass: 0xd6ab4d,
  grille: 0x453b2b,
  glass: 0x9ec1cf,
  canvasRoof: 0x3b3532,
  leather: 0x9a623c,
  wood: 0x9e7045,
  woodDark: 0x704d2e,
  bread: 0xd99b52,
  teaCrate: 0x678a58,
  sedanBlue: 0x436682,
  sedanGreen: 0x4d6e54,
  truckCream: 0xf0e3c8,
  truckRed: 0xb85f42,
  roadsterBurgundy: 0x8d3b3f,
  roadsterOchre: 0xc28a45,
};

function tintNonIndexed(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const count = g.attributes.position.count;
  const c = new THREE.Color(hex);
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

type PushFn = (
  hex: number,
  geo: THREE.BufferGeometry,
  pos: [number, number, number],
  rot?: [number, number, number],
) => void;

function buildVintageChassis(
  push: PushFn,
  headGeos: THREE.BufferGeometry[],
  tailGeos: THREE.BufferGeometry[],
  bodyColor: number,
  wheelbase = 0.2,
): void {
  const halfWb = wheelbase * 0.5;
  const wheelR = 0.036;
  const wheelX = 0.068;

  for (const sx of [-1, 1]) {
    for (const sz of [-halfWb, halfWb]) {
      const tire = new THREE.CylinderGeometry(wheelR, wheelR, 0.02, 8);
      tire.rotateZ(Math.PI / 2);
      push(COL.rubber, tire, [sx * wheelX, wheelR, sz]);

      const hub = new THREE.CylinderGeometry(wheelR * 0.56, wheelR * 0.56, 0.024, 8);
      hub.rotateZ(Math.PI / 2);
      push(COL.spoke, hub, [sx * wheelX, wheelR, sz]);
    }
  }

  push(COL.fender, new THREE.BoxGeometry(0.115, 0.022, wheelbase + 0.07), [0, 0.044, 0]);
  for (const sx of [-1, 1]) {
    push(COL.fender, new THREE.BoxGeometry(0.03, 0.01, wheelbase - 0.05), [sx * 0.068, 0.042, 0]);
    for (const sz of [-halfWb, halfWb]) {
      push(COL.fender, new THREE.BoxGeometry(0.034, 0.012, 0.072), [sx * 0.068, 0.076, sz]);
      const dropZ = sz > 0 ? sz + 0.038 : sz - 0.038;
      const dropAng = sz > 0 ? 0.65 : -0.65;
      push(
        COL.fender,
        new THREE.BoxGeometry(0.034, 0.012, 0.034),
        [sx * 0.068, 0.064, dropZ],
        [dropAng, 0, 0],
      );
    }
  }

  push(bodyColor, new THREE.BoxGeometry(0.088, 0.058, 0.11), [0, 0.082, halfWb - 0.02]);
  push(COL.brass, new THREE.BoxGeometry(0.086, 0.066, 0.016), [0, 0.084, halfWb + 0.038]);
  push(COL.grille, new THREE.BoxGeometry(0.066, 0.052, 0.018), [0, 0.083, halfWb + 0.039]);
  push(COL.brass, new THREE.CylinderGeometry(0.006, 0.008, 0.014, 6), [0, 0.122, halfWb + 0.038]);
  push(COL.brass, new THREE.BoxGeometry(0.135, 0.011, 0.012), [0, 0.042, halfWb + 0.058]);
  push(COL.fender, new THREE.BoxGeometry(0.125, 0.011, 0.012), [0, 0.042, -halfWb - 0.052]);

  for (const sx of [-1, 1]) {
    const lamp = new THREE.CylinderGeometry(0.013, 0.01, 0.02, 7);
    lamp.rotateX(Math.PI / 2);
    push(COL.brass, lamp, [sx * 0.048, 0.09, halfWb + 0.046]);

    const lens = new THREE.CylinderGeometry(0.011, 0.011, 0.006, 7);
    lens.rotateX(Math.PI / 2);
    lens.translate(sx * 0.048, 0.09, halfWb + 0.057);
    const lensNI = lens.index ? lens.toNonIndexed() : lens;
    if (lensNI !== lens) lens.dispose();
    if (lensNI.attributes.uv) lensNI.deleteAttribute('uv');
    headGeos.push(lensNI);

    const tail = new THREE.BoxGeometry(0.014, 0.014, 0.008);
    tail.translate(sx * 0.048, 0.066, -halfWb - 0.048);
    const tailNI = tail.index ? tail.toNonIndexed() : tail;
    if (tailNI !== tail) tail.dispose();
    if (tailNI.attributes.uv) tailNI.deleteAttribute('uv');
    tailGeos.push(tailNI);
  }
}

function buildCarTemplate(kind: VintageCarKind, altColor: boolean): CachedCarGeos {
  const bodyGeos: THREE.BufferGeometry[] = [];
  const headGeos: THREE.BufferGeometry[] = [];
  const tailGeos: THREE.BufferGeometry[] = [];

  const push: PushFn = (hex, geo, pos, rot) => {
    if (rot) {
      geo.rotateX(rot[0]);
      geo.rotateY(rot[1]);
      geo.rotateZ(rot[2]);
    }
    geo.translate(pos[0], pos[1], pos[2]);
    bodyGeos.push(tintNonIndexed(geo, hex));
  };

  if (kind === 'sedan') {
    const main = altColor ? COL.sedanGreen : COL.sedanBlue;
    const trim = altColor ? 0x3b5741 : 0x334f66;
    buildVintageChassis(push, headGeos, tailGeos, main, 0.2);

    push(main, new THREE.BoxGeometry(0.124, 0.062, 0.145), [0, 0.084, -0.052]);
    push(COL.glass, new THREE.BoxGeometry(0.114, 0.052, 0.132), [0, 0.138, -0.052]);
    for (const sx of [-0.057, 0.057]) {
      for (const sz of [-0.116, -0.048, 0.014]) {
        push(trim, new THREE.BoxGeometry(0.012, 0.056, 0.012), [sx, 0.138, sz]);
      }
    }
    push(COL.canvasRoof, new THREE.BoxGeometry(0.132, 0.018, 0.156), [0, 0.172, -0.052]);
    push(
      COL.canvasRoof,
      new THREE.BoxGeometry(0.124, 0.012, 0.025),
      [0, 0.168, 0.032],
      [0.22, 0, 0],
    );
    const spare = new THREE.CylinderGeometry(0.032, 0.032, 0.018, 8);
    spare.rotateX(Math.PI / 2);
    push(COL.rubber, spare, [0, 0.092, -0.132]);
    const spareHub = new THREE.CylinderGeometry(0.017, 0.017, 0.022, 8);
    spareHub.rotateX(Math.PI / 2);
    push(COL.spoke, spareHub, [0, 0.092, -0.132]);
  } else if (kind === 'truck') {
    buildVintageChassis(push, headGeos, tailGeos, COL.truckRed, 0.215);

    push(COL.truckRed, new THREE.BoxGeometry(0.124, 0.06, 0.072), [0, 0.084, 0.008]);
    push(COL.glass, new THREE.BoxGeometry(0.112, 0.05, 0.062), [0, 0.136, 0.008]);
    for (const sx of [-0.057, 0.057]) {
      for (const sz of [-0.022, 0.038]) {
        push(COL.truckCream, new THREE.BoxGeometry(0.012, 0.055, 0.012), [sx, 0.136, sz]);
      }
    }
    push(COL.truckCream, new THREE.BoxGeometry(0.134, 0.018, 0.086), [0, 0.169, 0.01]);

    push(COL.woodDark, new THREE.BoxGeometry(0.13, 0.018, 0.125), [0, 0.064, -0.092]);
    for (const sx of [-0.062, 0.062]) {
      push(COL.wood, new THREE.BoxGeometry(0.012, 0.044, 0.124), [sx, 0.092, -0.092]);
      for (const sz of [-0.145, -0.092, -0.038]) {
        push(COL.woodDark, new THREE.BoxGeometry(0.015, 0.052, 0.012), [sx, 0.094, sz]);
      }
    }
    push(COL.wood, new THREE.BoxGeometry(0.126, 0.042, 0.012), [0, 0.092, -0.15]);

    push(COL.teaCrate, new THREE.BoxGeometry(0.05, 0.044, 0.052), [-0.024, 0.095, -0.072]);
    push(COL.wood, new THREE.BoxGeometry(0.048, 0.032, 0.048), [0.028, 0.088, -0.114]);
    push(COL.bread, new THREE.IcosahedronGeometry(0.02, 0), [0.026, 0.112, -0.112]);
    push(COL.bread, new THREE.IcosahedronGeometry(0.016, 0), [-0.02, 0.124, -0.074]);
  } else {
    const main = altColor ? COL.roadsterOchre : COL.roadsterBurgundy;
    buildVintageChassis(push, headGeos, tailGeos, main, 0.205);

    push(main, new THREE.BoxGeometry(0.122, 0.05, 0.14), [0, 0.078, -0.048]);
    push(COL.leather, new THREE.BoxGeometry(0.096, 0.024, 0.068), [0, 0.094, -0.045]);
    push(
      COL.leather,
      new THREE.BoxGeometry(0.096, 0.046, 0.024),
      [0, 0.118, -0.082],
      [-0.18, 0, 0],
    );
    push(COL.canvasRoof, new THREE.BoxGeometry(0.124, 0.028, 0.038), [0, 0.114, -0.112]);
    push(COL.brass, new THREE.BoxGeometry(0.118, 0.048, 0.01), [0, 0.124, 0.022], [-0.26, 0, 0]);
    push(COL.glass, new THREE.BoxGeometry(0.102, 0.036, 0.012), [0, 0.124, 0.022], [-0.26, 0, 0]);

    const steer = new THREE.CylinderGeometry(0.018, 0.018, 0.006, 8);
    steer.rotateX(Math.PI / 3);
    push(COL.woodDark, steer, [-0.024, 0.116, -0.004]);

    const spare = new THREE.CylinderGeometry(0.031, 0.031, 0.018, 8);
    spare.rotateX(Math.PI / 2 - 0.22);
    push(COL.rubber, spare, [0, 0.088, -0.13]);
    const spareHub = new THREE.CylinderGeometry(0.016, 0.016, 0.022, 8);
    spareHub.rotateX(Math.PI / 2 - 0.22);
    push(COL.spoke, spareHub, [0, 0.088, -0.13]);
  }

  const body = mergeGeometries(bodyGeos, false);
  const head = mergeGeometries(headGeos, false);
  const tail = mergeGeometries(tailGeos, false);
  for (const g of bodyGeos) g.dispose();
  for (const g of headGeos) g.dispose();
  for (const g of tailGeos) g.dispose();

  return { body, head, tail };
}

/**
 * Creates a cached low-poly 1920s car mesh (3 draw calls, ~780–875 triangles, shared geometries).
 * Faces +Z with tires resting at y=0.
 */
export function createVintageCarMesh(kind: VintageCarKind, altColor = false): THREE.Group {
  const key = `${kind}_${altColor ? 1 : 0}`;
  let cached = templateCache.get(key);
  if (!cached) {
    cached = buildCarTemplate(kind, altColor);
    templateCache.set(key, cached);
  }
  const group = new THREE.Group();
  const bodyMesh = new THREE.Mesh(cached.body, CAR_MAT);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.sharedGeo = true;
  group.add(bodyMesh);

  const headMesh = new THREE.Mesh(cached.head, HEADLIGHT_MAT);
  headMesh.userData.sharedGeo = true;
  group.add(headMesh);

  const tailMesh = new THREE.Mesh(cached.tail, TAILLIGHT_MAT);
  tailMesh.userData.sharedGeo = true;
  group.add(tailMesh);

  return group;
}

export function setVintageCarLighting(twilightFactor: number): void {
  const t = Math.max(0, Math.min(1, twilightFactor));
  HEADLIGHT_MAT.emissiveIntensity = 0.35 + t * 2.85;
  TAILLIGHT_MAT.emissiveIntensity = 0.25 + t * 2.15;
}
