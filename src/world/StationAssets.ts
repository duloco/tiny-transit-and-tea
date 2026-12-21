import * as THREE from 'three';
import { createCozyCottage } from './CottageModel';
import { createCozyBakery } from './BakeryModel';
import { createCozyTeaShop } from './TeaShopModel';
import { createCozyGreenhouse } from './GreenhouseModel';
import { createCozyObservatory } from './ObservatoryModel';
import { createCozyTrainStation } from './TrainStationModel';

export type StationKind = 'tea_house' | 'bakery' | 'observatory' | 'train_station';
export type StructureKind = StationKind | 'cottage' | 'greenhouse';

export const STRUCTURE_VARIANTS: { id: StructureKind; label: string }[] = [
  { id: 'cottage', label: 'Casa' },
  { id: 'tea_house', label: 'Casa de Chá' },
  { id: 'bakery', label: 'Padaria' },
  { id: 'greenhouse', label: 'Estufa' },
  { id: 'observatory', label: 'Observatório' },
  { id: 'train_station', label: 'Estação' },
];

export interface StationVisual {
  group: THREE.Group;
  windowMat: THREE.MeshStandardMaterial;
  passengers: THREE.Group[];
  smokePuffs?: THREE.Mesh[];
}

export function createStationMesh(kind: StructureKind): StationVisual {
  if (kind === 'cottage') {
    const { group, windowMat, smokePuffs } = createCozyCottage();
    return { group, windowMat, passengers: [], smokePuffs };
  }

  if (kind === 'bakery') {
    const { group, windowMat, smokePuffs } = createCozyBakery();
    return { group, windowMat, passengers: [], smokePuffs };
  }

  if (kind === 'tea_house') {
    const { group, windowMat, smokePuffs } = createCozyTeaShop();
    return { group, windowMat, passengers: [], smokePuffs };
  }

  if (kind === 'greenhouse') {
    const { group, windowMat } = createCozyGreenhouse();
    return { group, windowMat, passengers: [] };
  }

  if (kind === 'train_station') {
    const { group, windowMat, smokePuffs } = createCozyTrainStation();
    return { group, windowMat, passengers: [], smokePuffs };
  }

  const { group, windowMat } = createCozyObservatory();
  return { group, windowMat, passengers: [] };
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
    const { group } = createStationMesh(id);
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
