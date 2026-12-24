import * as THREE from 'three';
import { createCozyCottage } from './CottageModel';
import { createCozyBakery } from './BakeryModel';
import { createCozyTeaShop } from './TeaShopModel';
import { createCozyGreenhouse } from './GreenhouseModel';
import { createCozyObservatory } from './ObservatoryModel';
import { createCozyTrainStation } from './TrainStationModel';
import { createDesertStructure, type DesertStructureKind } from './DesertStructureAssets';

export type StationKind =
  | 'tea_house'
  | 'bakery'
  | 'observatory'
  | 'train_station'
  | 'oasis_tent'
  | 'spice_market'
  | 'wind_tower'
  | 'sandstone_station';
export type StructureKind = StationKind | 'cottage' | 'greenhouse' | 'adobe_house';

export const STRUCTURE_VARIANTS: { id: StructureKind; label: string }[] = [
  { id: 'cottage', label: 'Casa' },
  { id: 'tea_house', label: 'Casa de Chá' },
  { id: 'bakery', label: 'Padaria' },
  { id: 'greenhouse', label: 'Estufa' },
  { id: 'observatory', label: 'Observatório' },
  { id: 'train_station', label: 'Estação' },
  { id: 'adobe_house', label: 'Adobe' },
  { id: 'oasis_tent', label: 'Tenda Chá' },
  { id: 'spice_market', label: 'Mercado' },
  { id: 'wind_tower', label: 'Torre Vento' },
  { id: 'sandstone_station', label: 'Est. Arenito' },
];

export interface StationVisual {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  passengers: THREE.Group[];
  smokePuffs?: THREE.Mesh[];
}

// Shared uniforms controlling slow snow & rain wetness on upward-facing structure roofs
const roofSnowUniform = { value: 0 };
const roofWetUniform = { value: 0 };
const patchedRoofMaterials = new WeakSet<THREE.Material>();

export function setRoofSnowAmount(amount: number): void {
  roofSnowUniform.value = THREE.MathUtils.clamp(amount, 0, 1);
}

export function getRoofSnowAmount(): number {
  return roofSnowUniform.value;
}

export function setRoofWetAmount(amount: number): void {
  roofWetUniform.value = THREE.MathUtils.clamp(amount, 0, 1);
}

export function getRoofWetAmount(): number {
  return roofWetUniform.value;
}

function attachRoofSnowShader(mat: THREE.MeshStandardMaterial): void {
  if (patchedRoofMaterials.has(mat)) return;
  patchedRoofMaterials.add(mat);
  mat.customProgramCacheKey = () => 'cozy-roof-weather-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowCover = roofSnowUniform;
    shader.uniforms.uWetAmount = roofWetUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vSnowWorldNormal;',
      )
      .replace(
        '#include <beginnormal_vertex>',
        '#include <beginnormal_vertex>\nvSnowWorldNormal = normalize(mat3(modelMatrix) * objectNormal);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uSnowCover;\nuniform float uWetAmount;\nvarying vec3 vSnowWorldNormal;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float upMask = smoothstep(0.32, 0.78, vSnowWorldNormal.y);
        float wetMask = upMask * uWetAmount;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.76, wetMask * 0.72);
        float snowMask = upMask * uSnowCover;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.97, 1.0), snowMask * 0.92);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.28, smoothstep(0.32, 0.78, vSnowWorldNormal.y) * uWetAmount * 0.85);`,
      );
  };
  mat.needsUpdate = true;
}

function applySnowToStructure(
  group: THREE.Group,
  windowMat: THREE.MeshStandardMaterial,
  smokePuffs?: THREE.Mesh[],
): void {
  const smokeSet = new Set(smokePuffs ?? []);
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (smokeSet.has(obj)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m === windowMat) continue;
      if (m instanceof THREE.MeshStandardMaterial) {
        attachRoofSnowShader(m);
      }
    }
  });
}

export function createStationMesh(kind: StructureKind, withRoofSnow = true): StationVisual {
  let visual: StationVisual;
  if (kind === 'cottage') {
    const { group, windowMat, smokePuffs } = createCozyCottage();
    visual = { group, windowMat, passengers: [], smokePuffs };
  } else if (kind === 'bakery') {
    const { group, windowMat, smokePuffs } = createCozyBakery();
    visual = { group, windowMat, passengers: [], smokePuffs };
  } else if (kind === 'tea_house') {
    const { group, windowMat, smokePuffs } = createCozyTeaShop();
    visual = { group, windowMat, passengers: [], smokePuffs };
  } else if (kind === 'greenhouse') {
    const { group, windowMat } = createCozyGreenhouse();
    visual = { group, windowMat, passengers: [] };
  } else if (kind === 'train_station') {
    const { group, windowMat, smokePuffs } = createCozyTrainStation();
    visual = { group, windowMat, passengers: [], smokePuffs };
  } else if (
    kind === 'adobe_house' ||
    kind === 'oasis_tent' ||
    kind === 'spice_market' ||
    kind === 'wind_tower' ||
    kind === 'sandstone_station'
  ) {
    const { group, windowMat, smokePuffs } = createDesertStructure(kind as DesertStructureKind);
    visual = { group, windowMat, passengers: [], smokePuffs };
  } else {
    const { group, windowMat } = createCozyObservatory();
    visual = { group, windowMat, passengers: [] };
  }

  if (withRoofSnow) {
    applySnowToStructure(visual.group, visual.windowMat, visual.smokePuffs);
  }
  return visual;
}

/**
 * Generates real 3D thumbnail data URLs for the HUD structure selector buttons.
 * Uses a single temporary offscreen renderer and disposes it immediately after.
 */
export function generateStructureThumbnails(size = 96): Record<StructureKind, string> {
  const result = {} as Record<StructureKind, string>;
  const offRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  offRenderer.setPixelRatio(1);
  offRenderer.setSize(size, size);
  offRenderer.outputColorSpace = THREE.SRGBColorSpace;
  offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  offRenderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8aa078, 1.35));
  const dir = new THREE.DirectionalLight(0xfff2dc, 1.45);
  dir.position.set(2.8, 4.2, 3.0);
  scene.add(dir);

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const dim = new THREE.Vector3();

  for (const { id } of STRUCTURE_VARIANTS) {
    const { group } = createStationMesh(id, false);
    // Compute bounding box so every structure (including 2-tile train station and tall observatory) fits cleanly
    box.setFromObject(group);
    box.getCenter(center);
    box.getSize(dim);

    const maxDim = Math.max(dim.x, dim.y, dim.z, 0.5);
    const half = maxDim * 0.72;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.updateProjectionMatrix();

    cam.position.set(center.x + 3.2, center.y + 2.4, center.z + 3.2);
    cam.lookAt(center);

    scene.add(group);
    offRenderer.render(scene, cam);
    result[id] = offRenderer.domElement.toDataURL('image/png');
    scene.remove(group);

    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) {
        obj.geometry.dispose();
      }
    });
  }

  offRenderer.dispose();
  return result;
}
