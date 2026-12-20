import * as THREE from 'three';
import { createCozyCottage } from './CottageModel';
import { createCozyBakery } from './BakeryModel';
import { createCozyTeaShop } from './TeaShopModel';
import { createCozyGreenhouse } from './GreenhouseModel';
import { createCozyObservatory } from './ObservatoryModel';
import { createCozyTrainStation } from './TrainStationModel';

export type StationKind = 'tea_house' | 'bakery' | 'observatory' | 'train_station';
export type StructureKind = StationKind | 'cottage' | 'greenhouse';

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
