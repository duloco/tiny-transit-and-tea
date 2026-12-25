import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type LampVariant = 'iron' | 'garden' | 'harbor';

export const LAMP_VARIANTS: { id: LampVariant; label: string }[] = [
  { id: 'iron', label: 'Clássico' },
  { id: 'garden', label: 'Jardim' },
  { id: 'harbor', label: 'Duplo' },
];

// Shared material pool across all lamp instances
const MATS = {
  iron: new THREE.MeshStandardMaterial({ color: 0x444649, roughness: 0.62, metalness: 0.45, flatShading: true }),
  ironDark: new THREE.MeshStandardMaterial({ color: 0x2f3134, roughness: 0.58, metalness: 0.5, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0x8c6040, roughness: 0.88, flatShading: true }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x64422a, roughness: 0.9, flatShading: true }),
  roof: new THREE.MeshStandardMaterial({ color: 0xc25d42, roughness: 0.78, flatShading: true }),
  stone: new THREE.MeshStandardMaterial({ color: 0x918d85, roughness: 0.92, flatShading: true }),
  moss: new THREE.MeshStandardMaterial({ color: 0x6f944d, roughness: 0.9, flatShading: true }),
  flowerPink: new THREE.MeshStandardMaterial({ color: 0xe67c8e, roughness: 0.82, flatShading: true }),
  flowerGold: new THREE.MeshStandardMaterial({ color: 0xf0bd4d, roughness: 0.82, flatShading: true }),
  flowerLav: new THREE.MeshStandardMaterial({ color: 0x9b82cf, roughness: 0.82, flatShading: true }),
  brass: new THREE.MeshStandardMaterial({ color: 0xd4a448, roughness: 0.36, metalness: 0.62, flatShading: true }),
};

export function getLampVariantCount(_variant: LampVariant): number {
  return 3;
}

type MatKey = keyof typeof MATS;

interface CachedLampTemplate {
  parts: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; castShadow: boolean }[];
  glowGeo: THREE.BufferGeometry;
  lightPos: [number, number, number];
}

const templateCache = new Map<string, CachedLampTemplate>();

function buildLampTemplate(variant: LampVariant, styleIdx: number): CachedLampTemplate {
  const buckets = new Map<MatKey, THREE.BufferGeometry[]>();
  const glowGeos: THREE.BufferGeometry[] = [];

  const push = (
    key: MatKey | 'glow',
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
    if (key === 'glow') {
      glowGeos.push(nonIdx);
    } else {
      const list = buckets.get(key) ?? [];
      list.push(nonIdx);
      buckets.set(key, list);
    }
  };

  const addPaverRing = (r: number): void => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      push('stone', new THREE.BoxGeometry(0.11, 0.016, 0.085), [Math.cos(a) * r, 0.008, Math.sin(a) * r], [0, -a, 0]);
    }
  };

  let lightPos: [number, number, number] = [0, 0.78, 0];

  if (variant === 'iron') {
    // Classic iron lamp silhouette kept consistent across all 3 base variations
    push('iron', new THREE.CylinderGeometry(0.088, 0.115, 0.06, 8), [0, 0.03, 0]);
    push('ironDark', new THREE.CylinderGeometry(0.052, 0.088, 0.16, 8), [0, 0.14, 0]);
    push('iron', new THREE.CylinderGeometry(0.062, 0.062, 0.03, 8), [0, 0.23, 0]);
    push('iron', new THREE.CylinderGeometry(0.032, 0.044, 0.44, 8), [0, 0.46, 0]);
    push('ironDark', new THREE.BoxGeometry(0.26, 0.02, 0.02), [0, 0.64, 0]);
    push('ironDark', new THREE.IcosahedronGeometry(0.02, 0), [-0.14, 0.64, 0]);
    push('ironDark', new THREE.IcosahedronGeometry(0.02, 0), [0.14, 0.64, 0]);
    push('ironDark', new THREE.CylinderGeometry(0.055, 0.04, 0.03, 6), [0, 0.69, 0]);
    push('glow', new THREE.CylinderGeometry(0.072, 0.052, 0.14, 4), [0, 0.775, 0], [0, Math.PI / 4, 0]);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      push('ironDark', new THREE.BoxGeometry(0.012, 0.145, 0.012), [sx * 0.046, 0.775, sz * 0.046]);
    }
    push('ironDark', new THREE.CylinderGeometry(0.0, 0.105, 0.1, 4), [0, 0.895, 0], [0, Math.PI / 4, 0]);
    push('iron', new THREE.IcosahedronGeometry(0.018, 0), [0, 0.95, 0]);

    if (styleIdx === 1) {
      addPaverRing(0.19);
    } else if (styleIdx === 2) {
      addPaverRing(0.185);
      push('moss', new THREE.IcosahedronGeometry(0.046, 0), [0.11, 0.042, 0.06], undefined, [1.2, 0.65, 1.0]);
      push('moss', new THREE.IcosahedronGeometry(0.038, 0), [-0.1, 0.036, -0.05], undefined, [1.1, 0.65, 0.95]);
      push('flowerGold', new THREE.IcosahedronGeometry(0.024, 0), [0.115, 0.076, 0.06]);
      push('flowerPink', new THREE.IcosahedronGeometry(0.02, 0), [0.085, 0.07, 0.08]);
    }
    // styleIdx === 0: bare clean base
    lightPos = [0, 0.775, 0];
  } else if (variant === 'garden') {
    // Classic wooden L-post silhouette kept consistent across all 3 base variations
    push('wood', new THREE.BoxGeometry(0.068, 0.8, 0.068), [-0.14, 0.4, 0]);
    push('woodDark', new THREE.BoxGeometry(0.095, 0.045, 0.095), [-0.14, 0.022, 0]);
    push('wood', new THREE.BoxGeometry(0.42, 0.052, 0.052), [0.04, 0.73, 0]);
    push('woodDark', new THREE.BoxGeometry(0.21, 0.032, 0.038), [-0.045, 0.63, 0], [0, 0, 0.72]);
    push('ironDark', new THREE.CylinderGeometry(0.01, 0.01, 0.09, 6), [0.18, 0.66, 0]);
    push('roof', new THREE.CylinderGeometry(0.016, 0.095, 0.078, 4), [0.18, 0.59, 0], [0, Math.PI / 4, 0]);
    push('glow', new THREE.CylinderGeometry(0.058, 0.042, 0.125, 4), [0.18, 0.49, 0], [0, Math.PI / 4, 0]);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      push('woodDark', new THREE.BoxGeometry(0.009, 0.13, 0.009), [0.18 + sx * 0.036, 0.49, sz * 0.036]);
    }
    push('woodDark', new THREE.BoxGeometry(0.078, 0.016, 0.078), [0.18, 0.42, 0]);

    if (styleIdx === 1) {
      // Compact flower box at foot of post
      push('wood', new THREE.BoxGeometry(0.22, 0.095, 0.135), [0.05, 0.048, 0.09]);
      push('moss', new THREE.BoxGeometry(0.19, 0.026, 0.105), [0.05, 0.098, 0.09]);
      push('flowerPink', new THREE.IcosahedronGeometry(0.028, 0), [-0.005, 0.126, 0.09]);
      push('flowerGold', new THREE.IcosahedronGeometry(0.026, 0), [0.055, 0.14, 0.105]);
      push('flowerPink', new THREE.IcosahedronGeometry(0.024, 0), [0.11, 0.122, 0.075]);
    } else if (styleIdx === 2) {
      // Small round stone planter & mossy tuft with lavender beside the post
      push('stone', new THREE.CylinderGeometry(0.075, 0.06, 0.082, 7), [-0.02, 0.041, 0.095]);
      push('moss', new THREE.IcosahedronGeometry(0.058, 0), [-0.02, 0.088, 0.095], undefined, [1.05, 0.55, 1.05]);
      push('flowerLav', new THREE.IcosahedronGeometry(0.032, 0), [-0.035, 0.125, 0.095]);
      push('flowerGold', new THREE.IcosahedronGeometry(0.024, 0), [0.01, 0.118, 0.11]);
      push('stone', new THREE.IcosahedronGeometry(0.04, 0), [-0.205, 0.025, -0.045], undefined, [1.2, 0.6, 0.95]);
      push('moss', new THREE.IcosahedronGeometry(0.034, 0), [-0.19, 0.035, 0.06], undefined, [1.1, 0.65, 1.0]);
    }
    // styleIdx === 0: bare clean base
    lightPos = [0.18, 0.49, 0];
  } else {
    // Classic double harbor lamp silhouette kept consistent across all 3 base variations
    push('iron', new THREE.CylinderGeometry(0.095, 0.12, 0.06, 8), [0, 0.03, 0]);
    push('wood', new THREE.CylinderGeometry(0.065, 0.092, 0.19, 8), [0, 0.15, 0]);
    push('ironDark', new THREE.CylinderGeometry(0.075, 0.075, 0.032, 8), [0, 0.25, 0]);
    push('iron', new THREE.CylinderGeometry(0.034, 0.048, 0.56, 8), [0, 0.54, 0]);
    push('ironDark', new THREE.CylinderGeometry(0.0, 0.048, 0.1, 6), [0, 0.87, 0]);
    push('ironDark', new THREE.BoxGeometry(0.66, 0.028, 0.028), [0, 0.75, 0]);
    for (const sx of [-1, 1]) {
      push('ironDark', new THREE.BoxGeometry(0.16, 0.02, 0.02), [sx * 0.1, 0.67, 0], [0, 0, sx * 0.78]);
      push('ironDark', new THREE.BoxGeometry(0.016, 0.07, 0.016), [sx * 0.3, 0.71, 0]);
      push('ironDark', new THREE.CylinderGeometry(0.0, 0.095, 0.085, 4), [sx * 0.3, 0.645, 0], [0, Math.PI / 4, 0]);
      push('glow', new THREE.CylinderGeometry(0.066, 0.044, 0.135, 4), [sx * 0.3, 0.545, 0], [0, Math.PI / 4, 0]);
      for (const [cx2, cz2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        push('ironDark', new THREE.BoxGeometry(0.01, 0.14, 0.01), [sx * 0.3 + cx2 * 0.042, 0.545, cz2 * 0.042]);
      }
      push('ironDark', new THREE.CylinderGeometry(0.032, 0.0, 0.04, 4), [sx * 0.3, 0.46, 0], [0, Math.PI / 4, 0]);
    }

    if (styleIdx === 1) {
      addPaverRing(0.2);
      for (const [vy, vx, vz] of [[0.29, 0.05, 0.03], [0.37, -0.04, 0.04], [0.74, 0.14, 0.02]]) {
        push('moss', new THREE.IcosahedronGeometry(0.028, 0), [vx, vy, vz], undefined, [1.2, 0.7, 0.9]);
      }
    } else if (styleIdx === 2) {
      addPaverRing(0.205);
      for (const sx of [-1, 1]) {
        push('moss', new THREE.IcosahedronGeometry(0.045, 0), [sx * 0.13, 0.04, 0.07], undefined, [1.2, 0.65, 1.0]);
        push(sx < 0 ? 'flowerLav' : 'flowerGold', new THREE.IcosahedronGeometry(0.026, 0), [sx * 0.135, 0.075, 0.07]);
      }
      push('stone', new THREE.IcosahedronGeometry(0.042, 0), [0.02, 0.028, -0.14], undefined, [1.25, 0.6, 0.95]);
    }
    // styleIdx === 0: bare clean base
    lightPos = [0, 0.56, 0];
  }

  const parts: CachedLampTemplate['parts'] = [];
  for (const [key, geos] of buckets.entries()) {
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    if (!merged) continue;
    merged.computeVertexNormals();
    parts.push({
      geometry: merged,
      material: MATS[key],
      castShadow: key !== 'stone' && key !== 'flowerPink' && key !== 'flowerGold',
    });
  }

  const mergedGlow = mergeGeometries(glowGeos, false);
  for (const geo of glowGeos) geo.dispose();
  if (!mergedGlow) {
    throw new Error(`Failed to merge glow geometry for lamp variant: ${variant}`);
  }
  mergedGlow.computeVertexNormals();

  return { parts, glowGeo: mergedGlow, lightPos };
}

const LAMP_SCALE: Record<LampVariant, number> = {
  iron: 0.58,
  garden: 0.58,
  harbor: 0.62,
};

export function createLampVariantMesh(variant: LampVariant, styleIdx = 0): {
  group: THREE.Group;
  lightOffset: THREE.Vector3;
  glowMat: THREE.MeshStandardMaterial;
} {
  const idx = ((Math.floor(styleIdx) % 3) + 3) % 3;
  const cacheKey = `${variant}_${idx}`;
  let template = templateCache.get(cacheKey);
  if (!template) {
    template = buildLampTemplate(variant, idx);
    templateCache.set(cacheKey, template);
  }

  // Outer wrapper stays at scale=1 so DioramaScene pop-in animations preserve LAMP_SCALE
  const group = new THREE.Group();
  const inner = new THREE.Group();
  const s = LAMP_SCALE[variant];
  inner.scale.setScalar(s);
  group.add(inner);

  for (const part of template.parts) {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.sharedGeo = true;
    inner.add(mesh);
  }

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a1,
    emissive: 0xffb347,
    emissiveIntensity: 0.7,
    roughness: 0.35,
  });
  const glowMesh = new THREE.Mesh(template.glowGeo, glowMat);
  glowMesh.userData.sharedGeo = true;
  inner.add(glowMesh);

  const lightOffset = new THREE.Vector3(
    template.lightPos[0] * s,
    template.lightPos[1] * s,
    template.lightPos[2] * s,
  );

  return { group, lightOffset, glowMat };
}

/**
 * Generates real 3D thumbnail data URLs for the HUD lamp selector buttons.
 * Uses a single temporary offscreen renderer and disposes it immediately after.
 */
export function generateLampThumbnails(size = 88): Record<LampVariant, string> {
  const result = {} as Record<LampVariant, string>;
  const offRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  offRenderer.setPixelRatio(1);
  offRenderer.setSize(size, size);
  offRenderer.outputColorSpace = THREE.SRGBColorSpace;
  offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  offRenderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8aa078, 1.45));
  const dir = new THREE.DirectionalLight(0xfff2dc, 1.5);
  dir.position.set(2.4, 3.8, 2.6);
  scene.add(dir);

  const cam = new THREE.OrthographicCamera(-0.38, 0.38, 0.38, -0.38, 0.1, 10);
  cam.position.set(1.8, 1.25, 1.8);
  cam.lookAt(0, 0.27, 0);

  for (const { id } of LAMP_VARIANTS) {
    const { group, glowMat } = createLampVariantMesh(id);
    glowMat.emissiveIntensity = 0.95;
    const baseGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.04, 8);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x8cb86f, roughness: 0.9, flatShading: true });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.02;
    group.add(base);
    scene.add(group);
    offRenderer.render(scene, cam);
    result[id] = offRenderer.domElement.toDataURL('image/png');
    scene.remove(group);
    baseGeo.dispose();
    baseMat.dispose();
    glowMat.dispose();
  }

  offRenderer.dispose();
  return result;
}
