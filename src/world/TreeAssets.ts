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

const templateCache = new Map<TreeVariant, CachedPart[]>();

function buildVariantTemplate(variant: TreeVariant): CachedPart[] {
  const buckets = new Map<MatKey, THREE.BufferGeometry[]>();

  const push = (
    key: MatKey,
    geo: THREE.BufferGeometry,
    pos?: [number, number, number],
    rot?: [number, number, number],
    scale?: [number, number, number],
  ): void => {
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

  if (variant === 'blossom') {
    push('trunk', new THREE.CylinderGeometry(0.055, 0.095, 0.36, 7), [0, 0.18, 0]);
    push('trunk', new THREE.CylinderGeometry(0.032, 0.05, 0.22, 6), [-0.09, 0.36, 0.03], [0.1, 0, 0.52]);
    push('trunk', new THREE.CylinderGeometry(0.03, 0.048, 0.2, 6), [0.1, 0.35, -0.03], [-0.1, 0, -0.48]);
    push('blossom', new THREE.IcosahedronGeometry(0.28, 0), [0, 0.58, 0], undefined, [1.08, 0.86, 1.0]);
    push('blossomAlt', new THREE.IcosahedronGeometry(0.19, 0), [-0.21, 0.5, 0.06], undefined, [1.0, 0.88, 0.95]);
    push('blossom', new THREE.IcosahedronGeometry(0.18, 0), [0.22, 0.52, -0.05], undefined, [1.0, 0.86, 0.92]);
    push('blossomAlt', new THREE.IcosahedronGeometry(0.16, 0), [-0.08, 0.54, -0.17]);
    // Low-poly pebbles & fallen petals
    push('stone', new THREE.IcosahedronGeometry(0.045, 0), [-0.26, 0.02, 0.21], undefined, [1.2, 0.55, 1.0]);
    push('stone', new THREE.IcosahedronGeometry(0.038, 0), [0.25, 0.018, 0.17], undefined, [1.1, 0.5, 0.9]);
    push('blossom', new THREE.BoxGeometry(0.045, 0.012, 0.032), [0.12, 0.008, 0.27], [0, 0.5, 0]);
    push('blossom', new THREE.BoxGeometry(0.038, 0.012, 0.028), [-0.14, 0.008, 0.29], [0, -0.4, 0]);
  } else if (variant === 'pine') {
    push('trunk', new THREE.CylinderGeometry(0.055, 0.095, 0.32, 7), [0, 0.16, 0]);
    push('pine', new THREE.ConeGeometry(0.34, 0.34, 7), [0, 0.38, 0]);
    push('pineAlt', new THREE.ConeGeometry(0.28, 0.33, 7), [0, 0.58, 0]);
    push('pine', new THREE.ConeGeometry(0.2, 0.32, 7), [0, 0.78, 0]);
    push('trunk', new THREE.IcosahedronGeometry(0.04, 0), [-0.21, 0.03, 0.22], undefined, [0.85, 1.1, 0.85]);
    push('trunk', new THREE.IcosahedronGeometry(0.034, 0), [0.22, 0.026, 0.18], undefined, [0.85, 1.05, 0.85]);
    push('stone', new THREE.IcosahedronGeometry(0.038, 0), [0.1, 0.018, -0.24], undefined, [1.2, 0.5, 0.9]);
  } else if (variant === 'oak') {
    push('trunk', new THREE.CylinderGeometry(0.075, 0.13, 0.36, 7), [0, 0.18, 0]);
    push('trunk', new THREE.CylinderGeometry(0.04, 0.062, 0.25, 6), [-0.11, 0.36, 0.02], [0.08, 0, 0.6]);
    push('trunk', new THREE.CylinderGeometry(0.04, 0.06, 0.24, 6), [0.11, 0.35, -0.02], [-0.08, 0, -0.58]);
    push('oak', new THREE.IcosahedronGeometry(0.28, 0), [0, 0.62, 0], undefined, [1.1, 0.86, 1.02]);
    push('oakAlt', new THREE.IcosahedronGeometry(0.19, 0), [-0.26, 0.5, 0.05], undefined, [1.0, 0.86, 0.96]);
    push('oakAlt', new THREE.IcosahedronGeometry(0.19, 0), [0.26, 0.5, 0.04], undefined, [1.0, 0.85, 0.96]);
    push('oak', new THREE.IcosahedronGeometry(0.16, 0), [-0.14, 0.48, -0.18]);
    push('oak', new THREE.IcosahedronGeometry(0.16, 0), [0.14, 0.48, 0.18]);
    push('oakAlt', new THREE.BoxGeometry(0.05, 0.012, 0.036), [-0.25, 0.008, 0.21], [0, 0.4, 0]);
    push('oak', new THREE.BoxGeometry(0.044, 0.012, 0.032), [0.23, 0.008, 0.22], [0, -0.5, 0]);
  } else if (variant === 'willow') {
    // Curved trunk seated into the lush canopy
    push('trunk', new THREE.CylinderGeometry(0.06, 0.11, 0.34, 7), [-0.03, 0.16, 0], [0, 0, -0.14]);
    push('trunk', new THREE.CylinderGeometry(0.044, 0.062, 0.28, 6), [0.04, 0.39, 0], [0, 0, 0.18]);
    // Cohesive dome crown + shoulder puffs
    push('willow', new THREE.IcosahedronGeometry(0.27, 0), [0, 0.58, 0], undefined, [1.26, 0.78, 1.22]);
    push('willowAlt', new THREE.IcosahedronGeometry(0.19, 0), [-0.19, 0.52, 0.05], undefined, [1.05, 0.85, 1.0]);
    push('willow', new THREE.IcosahedronGeometry(0.19, 0), [0.19, 0.52, -0.05], undefined, [1.05, 0.85, 1.0]);
    push('willowAlt', new THREE.IcosahedronGeometry(0.18, 0), [0, 0.51, 0.19], undefined, [1.05, 0.82, 0.95]);
    push('willow', new THREE.IcosahedronGeometry(0.18, 0), [0, 0.51, -0.19], undefined, [1.05, 0.82, 0.95]);
    // 8 drooping curtains tucked cleanly inside the canopy rim (6-sided for low poly count)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.18;
      const r = 0.205;
      const h = 0.34 + (i % 2) * 0.09;
      push(
        i % 2 === 0 ? 'willowAlt' : 'willow',
        new THREE.CylinderGeometry(0.125, 0.036, h, 5),
        [Math.cos(a) * r, 0.57 - h / 2, Math.sin(a) * r],
        [Math.sin(a) * 0.08, a, -Math.cos(a) * 0.08],
      );
    }
    // Small stone accent
    push('stone', new THREE.IcosahedronGeometry(0.038, 0), [-0.25, 0.018, 0.23], undefined, [1.2, 0.5, 1.0]);
  } else {
    // cypress — wider lower foliage base tapering smoothly to a crisp point
    push('trunk', new THREE.CylinderGeometry(0.048, 0.072, 0.22, 6), [0, 0.11, 0]);
    push('cypress', new THREE.CylinderGeometry(0.21, 0.135, 0.25, 7), [0, 0.3, 0]);
    push('cypressAlt', new THREE.CylinderGeometry(0.155, 0.21, 0.31, 7), [0, 0.57, 0]);
    push('cypress', new THREE.CylinderGeometry(0.0, 0.155, 0.34, 7), [0, 0.89, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      push(
        'stone',
        new THREE.IcosahedronGeometry(0.036, 0),
        [Math.cos(a) * 0.28, 0.018, Math.sin(a) * 0.28],
        undefined,
        [1.2, 0.55, 0.9],
      );
    }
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
 * Creates a low-draw-call tree group backed by cached shared BufferGeometries & Materials.
 * Meshes are flagged with `userData.sharedGeo = true` so removal never disposes cached data.
 */
export function createTreeVariantMesh(variant: TreeVariant): THREE.Group {
  let template = templateCache.get(variant);
  if (!template) {
    template = buildVariantTemplate(variant);
    templateCache.set(variant, template);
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

  const cam = new THREE.OrthographicCamera(-0.62, 0.62, 0.62, -0.62, 0.1, 10);
  cam.position.set(2.2, 1.7, 2.2);
  cam.lookAt(0, 0.44, 0);

  for (const { id } of TREE_VARIANTS) {
    const model = createTreeVariantMesh(id);
    // Tiny grass disc base in thumbnail only
    const baseGeo = new THREE.CylinderGeometry(0.36, 0.38, 0.06, 8);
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
