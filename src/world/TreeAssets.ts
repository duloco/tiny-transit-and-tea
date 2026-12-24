import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type TreeVariant = 'blossom' | 'pine' | 'oak' | 'willow' | 'cypress';

export const TREE_VARIANTS: { id: TreeVariant; label: string }[] = [
  { id: 'blossom', label: 'Cerejeira' },
  { id: 'pine', label: 'Pinheiro' },
  { id: 'oak', label: 'Carvalho' },
  { id: 'willow', label: 'Salgueiro' },
  { id: 'cypress', label: 'Cipreste' },
];

// Single shared material pool across all tree instances (flat-shaded low-poly)
const MATS = {
  trunk: new THREE.MeshStandardMaterial({ color: 0x745139, roughness: 0.92, flatShading: true }),
  stone: new THREE.MeshStandardMaterial({ color: 0x918d85, roughness: 0.9, flatShading: true }),
  moss: new THREE.MeshStandardMaterial({ color: 0x6b9454, roughness: 0.9, flatShading: true }),
  blossom: new THREE.MeshStandardMaterial({ color: 0xf1b0c2, roughness: 0.82, flatShading: true }),
  blossomAlt: new THREE.MeshStandardMaterial({ color: 0xe68ea6, roughness: 0.84, flatShading: true }),
  pine: new THREE.MeshStandardMaterial({ color: 0x557a50, roughness: 0.84, flatShading: true }),
  pineAlt: new THREE.MeshStandardMaterial({ color: 0x678f5d, roughness: 0.84, flatShading: true }),
  oak: new THREE.MeshStandardMaterial({ color: 0xd9863f, roughness: 0.84, flatShading: true }),
  oakAlt: new THREE.MeshStandardMaterial({ color: 0xbe5d32, roughness: 0.86, flatShading: true }),
  willow: new THREE.MeshStandardMaterial({ color: 0x82a458, roughness: 0.86, flatShading: true }),
  willowAlt: new THREE.MeshStandardMaterial({ color: 0x6f9148, roughness: 0.88, flatShading: true }),
  cypress: new THREE.MeshStandardMaterial({ color: 0x54784f, roughness: 0.84, flatShading: true }),
  cypressAlt: new THREE.MeshStandardMaterial({ color: 0x648b5b, roughness: 0.84, flatShading: true }),
};

type MatKey = keyof typeof MATS;

interface CachedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  castShadow: boolean;
}

const templateCache = new Map<string, CachedPart[]>();

type PushFn = (
  key: MatKey,
  geo: THREE.BufferGeometry,
  pos?: [number, number, number],
  rot?: [number, number, number],
  scale?: [number, number, number],
) => void;

function addSinglePine(
  push: PushFn,
  x: number,
  z: number,
  s: number,
  lean = 0,
  altFirst = false,
  hMul = 1.32,
): void {
  const c1: MatKey = altFirst ? 'pineAlt' : 'pine';
  const c2: MatKey = altFirst ? 'pine' : 'pineAlt';
  const h = s * hMul;
  push('trunk', new THREE.CylinderGeometry(0.024 * s, 0.042 * s, 0.22 * h, 6), [x, 0.11 * h, z], [0, 0, lean]);
  push(c1, new THREE.ConeGeometry(0.165 * s, 0.25 * h, 7), [x + lean * 0.18 * h, 0.27 * h, z], [0, 0, lean]);
  push(c2, new THREE.ConeGeometry(0.128 * s, 0.23 * h, 7), [x + lean * 0.28 * h, 0.42 * h, z], [0, 0.4, lean]);
  push(c1, new THREE.ConeGeometry(0.09 * s, 0.22 * h, 7), [x + lean * 0.36 * h, 0.56 * h, z], [0, 0.8, lean]);
}

function addSingleCypress(
  push: PushFn,
  x: number,
  z: number,
  s: number,
  lean = 0,
  altFirst = false,
  hMul = 1.3,
): void {
  const c1: MatKey = altFirst ? 'cypressAlt' : 'cypress';
  const c2: MatKey = altFirst ? 'cypress' : 'cypressAlt';
  const h = s * hMul;
  push('trunk', new THREE.CylinderGeometry(0.02 * s, 0.034 * s, 0.14 * h, 6), [x, 0.07 * h, z], [0, 0, lean]);
  push(c1, new THREE.CylinderGeometry(0.098 * s, 0.068 * s, 0.22 * h, 7), [x + lean * 0.12 * h, 0.21 * h, z], [0, 0, lean]);
  push(c2, new THREE.CylinderGeometry(0.074 * s, 0.098 * s, 0.25 * h, 7), [x + lean * 0.22 * h, 0.43 * h, z], [0, 0.35, lean]);
  push(c1, new THREE.CylinderGeometry(0.0, 0.074 * s, 0.27 * h, 7), [x + lean * 0.32 * h, 0.67 * h, z], [0, 0.7, lean]);
}

function addSingleBlossom(push: PushFn, x: number, z: number, s: number, lean = 0, altFirst = false): void {
  const c1: MatKey = altFirst ? 'blossomAlt' : 'blossom';
  const c2: MatKey = altFirst ? 'blossom' : 'blossomAlt';
  const h = s * 1.15;
  push('trunk', new THREE.CylinderGeometry(0.032 * s, 0.056 * s, 0.30 * h, 6), [x, 0.15 * h, z], [0, 0, lean]);
  push('trunk', new THREE.CylinderGeometry(0.02 * s, 0.03 * s, 0.16 * h, 5), [x - 0.06 * s, 0.30 * h, z + 0.02 * s], [0.08, 0, 0.5 + lean]);
  push('trunk', new THREE.CylinderGeometry(0.018 * s, 0.028 * s, 0.15 * h, 5), [x + 0.065 * s, 0.29 * h, z - 0.02 * s], [-0.08, 0, -0.45 + lean]);
  push(c1, new THREE.IcosahedronGeometry(0.185 * s, 0), [x, 0.47 * h, z], undefined, [1.06, 0.9, 1.0]);
  push(c2, new THREE.IcosahedronGeometry(0.125 * s, 0), [x - 0.135 * s, 0.41 * h, z + 0.04 * s], undefined, [1.0, 0.9, 0.94]);
  push(c1, new THREE.IcosahedronGeometry(0.12 * s, 0), [x + 0.14 * s, 0.42 * h, z - 0.035 * s], undefined, [1.0, 0.88, 0.92]);
  push(c2, new THREE.IcosahedronGeometry(0.105 * s, 0), [x - 0.05 * s, 0.44 * h, z - 0.11 * s]);
}

function addSingleOak(push: PushFn, x: number, z: number, s: number, lean = 0, altFirst = false): void {
  const c1: MatKey = altFirst ? 'oakAlt' : 'oak';
  const c2: MatKey = altFirst ? 'oak' : 'oakAlt';
  const h = s * 1.15;
  push('trunk', new THREE.CylinderGeometry(0.042 * s, 0.072 * s, 0.30 * h, 6), [x, 0.15 * h, z], [0, 0, lean]);
  push('trunk', new THREE.CylinderGeometry(0.022 * s, 0.036 * s, 0.18 * h, 5), [x - 0.068 * s, 0.30 * h, z + 0.01 * s], [0.06, 0, 0.55 + lean]);
  push('trunk', new THREE.CylinderGeometry(0.022 * s, 0.035 * s, 0.17 * h, 5), [x + 0.068 * s, 0.29 * h, z - 0.01 * s], [-0.06, 0, -0.52 + lean]);
  push(c1, new THREE.IcosahedronGeometry(0.19 * s, 0), [x, 0.48 * h, z], undefined, [1.08, 0.9, 1.0]);
  push(c2, new THREE.IcosahedronGeometry(0.13 * s, 0), [x - 0.16 * s, 0.40 * h, z + 0.03 * s], undefined, [1.0, 0.9, 0.96]);
  push(c2, new THREE.IcosahedronGeometry(0.13 * s, 0), [x + 0.16 * s, 0.40 * h, z + 0.025 * s], undefined, [1.0, 0.88, 0.96]);
  push(c1, new THREE.IcosahedronGeometry(0.11 * s, 0), [x - 0.08 * s, 0.39 * h, z - 0.12 * s]);
  push(c1, new THREE.IcosahedronGeometry(0.11 * s, 0), [x + 0.08 * s, 0.39 * h, z + 0.12 * s]);
}

function addBush(push: PushFn, key: MatKey, x: number, z: number, r: number): void {
  push(key, new THREE.IcosahedronGeometry(r, 0), [x, r * 0.62, z], undefined, [1.22, 0.72, 1.1]);
}

function addStone(push: PushFn, x: number, z: number, r: number): void {
  push('stone', new THREE.IcosahedronGeometry(r, 0), [x, r * 0.42, z], undefined, [1.2, 0.52, 0.92]);
}

function buildVariantTemplate(variant: TreeVariant, styleIdx: number): CachedPart[] {
  const buckets = new Map<MatKey, THREE.BufferGeometry[]>();

  const push: PushFn = (key, geo, pos, rot, scale) => {
    if (scale) geo.scale(scale[0], scale[1], scale[2]);
    if (rot) {
      geo.rotateX(rot[0]);
      geo.rotateY(rot[1]);
      geo.rotateZ(rot[2]);
    }
    if (pos) geo.translate(pos[0], pos[1], pos[2]);
    const nonIdx = geo.index ? geo.toNonIndexed() : geo;
    if (nonIdx !== geo) geo.dispose();
    const list = buckets.get(key) ?? [];
    list.push(nonIdx);
    buckets.set(key, list);
  };

  if (variant === 'pine') {
    // Dense mini pine forest: 5 tall slender pines with staggered heights
    const layouts: [number, number, number, number, boolean][] [] = [
      [
        [-0.22, -0.18, 0.98, 0.02, false],
        [0.18, -0.16, 0.86, -0.03, true],
        [-0.02, 0.02, 1.06, 0.01, true],
        [-0.20, 0.22, 0.66, 0.04, false],
        [0.21, 0.19, 0.78, -0.03, false],
      ],
      [
        [0.20, -0.19, 1.02, -0.02, true],
        [-0.18, -0.16, 0.84, 0.03, false],
        [0.04, 0.01, 0.92, -0.01, false],
        [-0.22, 0.19, 0.74, 0.03, true],
        [0.18, 0.22, 0.62, -0.04, true],
      ],
      [
        [-0.06, -0.22, 1.04, 0.02, false],
        [-0.25, 0.02, 0.78, 0.04, true],
        [0.23, -0.04, 0.88, -0.03, true],
        [-0.08, 0.22, 0.68, 0.03, false],
        [0.16, 0.20, 0.80, -0.02, false],
      ],
    ];
    for (const [x, z, s, lean, alt] of layouts[styleIdx]) {
      addSinglePine(push, x, z, s, lean, alt, 1.32);
    }
    addBush(push, 'moss', 0.05, -0.26, 0.055);
    addStone(push, 0.04, 0.26, 0.034);
  } else if (variant === 'cypress') {
    // Dense Tuscan cypress grove: 5 tall sleek cypresses per tile
    const layouts: [number, number, number, number, boolean][][] = [
      [
        [-0.19, -0.16, 0.96, 0.02, false],
        [0.15, -0.18, 0.82, -0.02, true],
        [-0.02, -0.01, 1.04, 0.01, true],
        [-0.20, 0.16, 0.66, 0.03, false],
        [0.17, 0.17, 0.76, -0.02, false],
      ],
      [
        [0.16, -0.17, 0.98, -0.02, true],
        [-0.18, -0.14, 0.78, 0.02, false],
        [0.02, 0.02, 0.90, 0.01, false],
        [-0.19, 0.19, 0.70, 0.03, true],
        [0.20, 0.15, 0.62, -0.03, true],
      ],
      [
        [-0.05, -0.20, 1.02, 0.01, false],
        [-0.22, 0.03, 0.74, 0.02, true],
        [0.21, -0.02, 0.86, -0.02, true],
        [-0.09, 0.20, 0.68, 0.02, false],
        [0.15, 0.20, 0.78, -0.01, false],
      ],
    ];
    for (const [x, z, s, lean, alt] of layouts[styleIdx]) {
      addSingleCypress(push, x, z, s, lean, alt, 1.32);
    }
    addBush(push, 'moss', 0.24, -0.20, 0.052);
    addStone(push, -0.24, -0.20, 0.032);
    addStone(push, 0.02, 0.25, 0.03);
  } else if (variant === 'blossom') {
    // 2 delicate cherry trees: 1 main + 1 younger companion with fallen petals
    const layouts: [number, number, number, number, boolean][][] = [
      [[-0.11, -0.07, 0.94, -0.04, false], [0.18, 0.14, 0.66, 0.09, true]],
      [[0.10, -0.09, 0.92, 0.04, true], [-0.18, 0.14, 0.68, -0.08, false]],
      [[-0.06, -0.11, 0.96, 0.02, false], [0.19, 0.09, 0.62, 0.10, true]],
    ];
    for (const [x, z, s, lean, alt] of layouts[styleIdx]) {
      addSingleBlossom(push, x, z, s, lean, alt);
    }
    addStone(push, -0.22, 0.20, 0.038);
    push('blossom', new THREE.BoxGeometry(0.042, 0.01, 0.03), [0.06, 0.006, 0.24], [0, 0.4, 0]);
    push('blossomAlt', new THREE.BoxGeometry(0.036, 0.01, 0.026), [-0.12, 0.006, 0.26], [0, -0.5, 0]);
    push('blossom', new THREE.BoxGeometry(0.032, 0.01, 0.024), [0.24, 0.006, -0.08], [0, 0.9, 0]);
  } else if (variant === 'oak') {
    // 1 medium autumn oak + 1 smaller companion/sapling + low autumn tuft
    const layouts: [number, number, number, number, boolean][][] = [
      [[-0.09, -0.06, 0.94, -0.03, false], [0.20, 0.15, 0.56, 0.07, true]],
      [[0.09, -0.07, 0.92, 0.03, true], [-0.20, 0.15, 0.58, -0.06, false]],
      [[-0.05, -0.09, 0.96, 0.01, false], [0.19, 0.10, 0.52, 0.08, true]],
    ];
    for (const [x, z, s, lean, alt] of layouts[styleIdx]) {
      addSingleOak(push, x, z, s, lean, alt);
    }
    addBush(push, 'oakAlt', -0.21, 0.19, 0.068);
    addStone(push, 0.22, -0.18, 0.036);
    push('oak', new THREE.BoxGeometry(0.042, 0.01, 0.03), [0.02, 0.006, 0.24], [0, 0.5, 0]);
  } else {
    // willow — compact sculpted weeping willow + 2 low mossy shrubs & river stone
    const offsetX = styleIdx === 1 ? 0.05 : styleIdx === 2 ? -0.05 : 0;
    const lean = styleIdx === 1 ? 0.12 : -0.12;
    const s = 0.78;
    push('trunk', new THREE.CylinderGeometry(0.048 * s, 0.09 * s, 0.30 * s, 6), [offsetX - 0.025, 0.15 * s, 0], [0, 0, lean]);
    push('trunk', new THREE.CylinderGeometry(0.035 * s, 0.052 * s, 0.24 * s, 6), [offsetX + 0.03, 0.34 * s, 0], [0, 0, -lean * 1.15]);
    push('willow', new THREE.IcosahedronGeometry(0.24 * s, 0), [offsetX, 0.51 * s, 0], undefined, [1.24, 0.76, 1.18]);
    push('willowAlt', new THREE.IcosahedronGeometry(0.165 * s, 0), [offsetX - 0.16 * s, 0.45 * s, 0.04 * s], undefined, [1.04, 0.84, 1.0]);
    push('willow', new THREE.IcosahedronGeometry(0.165 * s, 0), [offsetX + 0.16 * s, 0.45 * s, -0.04 * s], undefined, [1.04, 0.84, 1.0]);
    push('willowAlt', new THREE.IcosahedronGeometry(0.155 * s, 0), [offsetX, 0.44 * s, 0.16 * s], undefined, [1.04, 0.82, 0.95]);
    push('willow', new THREE.IcosahedronGeometry(0.155 * s, 0), [offsetX, 0.44 * s, -0.16 * s], undefined, [1.04, 0.82, 0.95]);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + styleIdx * 0.4;
      const r = 0.175 * s;
      const h = (0.30 + (i % 2) * 0.08) * s;
      push(
        i % 2 === 0 ? 'willowAlt' : 'willow',
        new THREE.CylinderGeometry(0.105 * s, 0.032 * s, h, 5),
        [offsetX + Math.cos(a) * r, 0.49 * s - h / 2, Math.sin(a) * r],
        [Math.sin(a) * 0.08, a, -Math.cos(a) * 0.08],
      );
    }
    addBush(push, 'moss', -0.22, 0.16, 0.072);
    addBush(push, 'willowAlt', 0.22, -0.14, 0.064);
    addStone(push, 0.18, 0.20, 0.042);
  }

  const parts: CachedPart[] = [];
  for (const [key, geos] of buckets.entries()) {
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) continue;
    merged.computeVertexNormals();
    parts.push({
      geometry: merged,
      material: MATS[key],
      castShadow: key !== 'stone',
    });
  }
  return parts;
}

/**
 * Creates a low-draw-call tree grove group backed by cached shared BufferGeometries & Materials.
 * Meshes are flagged with `userData.sharedGeo = true` so removal never disposes cached data.
 */
export function createTreeVariantMesh(variant: TreeVariant, seed = 0): THREE.Group {
  const styleIdx = ((Math.abs(Math.floor(seed)) % 3) + 3) % 3;
  const cacheKey = `${variant}:${styleIdx}`;
  let template = templateCache.get(cacheKey);
  if (!template) {
    template = buildVariantTemplate(variant, styleIdx);
    templateCache.set(cacheKey, template);
  }
  const group = new THREE.Group();
  for (const part of template) {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.sharedGeo = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Creates a single centered tree (no extra grove companions or floating bushes/stones)
 * sized cleanly for placing on dry pond/stream banks.
 */
export function createSingleBankTreeMesh(variant: TreeVariant, seed = 0): THREE.Group {
  const styleIdx = ((Math.abs(Math.floor(seed)) % 3) + 3) % 3;
  const cacheKey = `bank_single:${variant}:${styleIdx}`;
  let template = templateCache.get(cacheKey);
  if (!template) {
    const buckets = new Map<MatKey, THREE.BufferGeometry[]>();
    const push: PushFn = (key, geo, pos, rot, scale) => {
      if (scale) geo.scale(scale[0], scale[1], scale[2]);
      if (rot) {
        geo.rotateX(rot[0]);
        geo.rotateY(rot[1]);
        geo.rotateZ(rot[2]);
      }
      if (pos) geo.translate(pos[0], pos[1], pos[2]);
      const nonIdx = geo.index ? geo.toNonIndexed() : geo;
      if (nonIdx !== geo) geo.dispose();
      const list = buckets.get(key) ?? [];
      list.push(nonIdx);
      buckets.set(key, list);
    };
    const lean = styleIdx === 1 ? 0.04 : styleIdx === 2 ? -0.04 : 0.01;
    const alt = styleIdx === 1;
    if (variant === 'pine') {
      addSinglePine(push, 0, 0, 0.88, lean, alt, 1.24);
    } else if (variant === 'cypress') {
      addSingleCypress(push, 0, 0, 0.86, lean, alt, 1.22);
    } else if (variant === 'blossom') {
      addSingleBlossom(push, 0, 0, 0.84, lean, alt);
    } else if (variant === 'oak') {
      addSingleOak(push, 0, 0, 0.82, lean, alt);
    } else {
      // Single compact weeping willow (no side bushes or stones)
      const s = 0.68;
      push('trunk', new THREE.CylinderGeometry(0.048 * s, 0.09 * s, 0.3 * s, 6), [0, 0.15 * s, 0], [0, 0, lean]);
      push('trunk', new THREE.CylinderGeometry(0.035 * s, 0.052 * s, 0.24 * s, 6), [0.02, 0.34 * s, 0], [0, 0, -lean * 1.15]);
      push('willow', new THREE.IcosahedronGeometry(0.24 * s, 0), [0, 0.51 * s, 0], undefined, [1.22, 0.76, 1.16]);
      push('willowAlt', new THREE.IcosahedronGeometry(0.16 * s, 0), [-0.15 * s, 0.45 * s, 0.03 * s], undefined, [1.02, 0.84, 1.0]);
      push('willow', new THREE.IcosahedronGeometry(0.16 * s, 0), [0.15 * s, 0.45 * s, -0.03 * s], undefined, [1.02, 0.84, 1.0]);
      push('willowAlt', new THREE.IcosahedronGeometry(0.15 * s, 0), [0, 0.44 * s, 0.15 * s], undefined, [1.02, 0.82, 0.95]);
      push('willow', new THREE.IcosahedronGeometry(0.15 * s, 0), [0, 0.44 * s, -0.15 * s], undefined, [1.02, 0.82, 0.95]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + styleIdx * 0.4;
        const r = 0.17 * s;
        const h = (0.28 + (i % 2) * 0.06) * s;
        push(
          i % 2 === 0 ? 'willowAlt' : 'willow',
          new THREE.CylinderGeometry(0.1 * s, 0.03 * s, h, 5),
          [Math.cos(a) * r, 0.49 * s - h / 2, Math.sin(a) * r],
          [Math.sin(a) * 0.08, a, -Math.cos(a) * 0.08],
        );
      }
    }
    template = [];
    for (const [key, geos] of buckets.entries()) {
      const merged = mergeGeometries(geos, false);
      for (const geo of geos) geo.dispose();
      if (!merged) continue;
      merged.computeVertexNormals();
      template.push({
        geometry: merged,
        material: MATS[key],
        castShadow: true,
      });
    }
    templateCache.set(cacheKey, template);
  }
  const group = new THREE.Group();
  for (const part of template) {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.sharedGeo = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Generates real 3D thumbnail data URLs for the HUD tree selector buttons.
 * Uses a single temporary offscreen renderer and disposes it immediately after.
 */
export function generateTreeThumbnails(size = 88): Record<TreeVariant, string> {
  const result = {} as Record<TreeVariant, string>;
  const offRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  offRenderer.setPixelRatio(1);
  offRenderer.setSize(size, size);
  offRenderer.outputColorSpace = THREE.SRGBColorSpace;
  offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  offRenderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8aa078, 1.35));
  const dir = new THREE.DirectionalLight(0xfff2dc, 1.45);
  dir.position.set(2.4, 3.8, 2.6);
  scene.add(dir);

  const cam = new THREE.OrthographicCamera(-0.6, 0.6, 0.6, -0.6, 0.1, 10);
  cam.position.set(2.2, 1.65, 2.2);
  cam.lookAt(0, 0.44, 0);

  for (const { id } of TREE_VARIANTS) {
    const model = createTreeVariantMesh(id, 0);
    // Tiny grass disc base in thumbnail only
    const baseGeo = new THREE.CylinderGeometry(0.4, 0.42, 0.06, 8);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x8cb86f, roughness: 0.9, flatShading: true });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.03;
    model.add(base);
    scene.add(model);
    offRenderer.render(scene, cam);
    result[id] = offRenderer.domElement.toDataURL('image/png');
    scene.remove(model);
    baseGeo.dispose();
    baseMat.dispose();
  }

  offRenderer.dispose();
  return result;
}
