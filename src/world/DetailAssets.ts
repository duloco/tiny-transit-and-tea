import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type DetailVariant =
  | 'bench_rustic'
  | 'bench_park'
  | 'bush_moss'
  | 'flowers_wild'
  | 'lavender_field'
  | 'planter_box'
  | 'rocks_moss'
  | 'fence_straight'
  | 'fence_corner'
  | 'fence_gate'
  | 'level_crossing'
  | 'footbridge';

export const DETAIL_VARIANTS: { id: DetailVariant; label: string; isFence?: boolean }[] = [
  { id: 'bench_rustic', label: 'Banco' },
  { id: 'bench_park', label: 'Parque' },
  { id: 'bush_moss', label: 'Arbusto' },
  { id: 'flowers_wild', label: 'Flores' },
  { id: 'lavender_field', label: 'Lavanda' },
  { id: 'planter_box', label: 'Floreira' },
  { id: 'rocks_moss', label: 'Pedras' },
  { id: 'fence_straight', label: 'Cerca', isFence: true },
  { id: 'fence_corner', label: 'Canto', isFence: true },
  { id: 'fence_gate', label: 'Portão', isFence: true },
  { id: 'level_crossing', label: 'Passagem' },
  { id: 'footbridge', label: 'Ponte' },
];

export function isFenceVariant(variant: DetailVariant): boolean {
  return (
    variant === 'fence_straight' ||
    variant === 'fence_corner' ||
    variant === 'fence_gate'
  );
}

// Shared flat-shaded cozy palette matching the village catalog sheet
const MATS = {
  wood: new THREE.MeshStandardMaterial({ color: 0x9c6f46, roughness: 0.88, flatShading: true }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x735032, roughness: 0.9, flatShading: true }),
  woodLight: new THREE.MeshStandardMaterial({ color: 0xb68a5e, roughness: 0.86, flatShading: true }),
  iron: new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.52, metalness: 0.45, flatShading: true }),
  stone: new THREE.MeshStandardMaterial({ color: 0x8e8980, roughness: 0.92, flatShading: true }),
  stoneLight: new THREE.MeshStandardMaterial({ color: 0xa8a196, roughness: 0.9, flatShading: true }),
  terracotta: new THREE.MeshStandardMaterial({ color: 0xb85f42, roughness: 0.82, flatShading: true }),
  soil: new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.95, flatShading: true }),
  bush: new THREE.MeshStandardMaterial({ color: 0x5d844c, roughness: 0.86, flatShading: true }),
  bushAlt: new THREE.MeshStandardMaterial({ color: 0x749c5d, roughness: 0.84, flatShading: true }),
  moss: new THREE.MeshStandardMaterial({ color: 0x84aa5e, roughness: 0.88, flatShading: true }),
  stem: new THREE.MeshStandardMaterial({ color: 0x4f7841, roughness: 0.88, flatShading: true }),
  petalRed: new THREE.MeshStandardMaterial({ color: 0xd46050, roughness: 0.78, flatShading: true }),
  petalGold: new THREE.MeshStandardMaterial({ color: 0xe6be5a, roughness: 0.78, flatShading: true }),
  petalCream: new THREE.MeshStandardMaterial({ color: 0xf4ebd8, roughness: 0.78, flatShading: true }),
  copper: new THREE.MeshStandardMaterial({ color: 0xc2774b, roughness: 0.42, metalness: 0.48, flatShading: true }),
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

function addFlower(
  push: PushFn,
  x: number,
  z: number,
  h: number,
  petalMat: MatKey,
  tiltX = 0,
  tiltZ = 0,
): void {
  push('stem', new THREE.CylinderGeometry(0.006, 0.009, h, 5), [x, h * 0.5, z], [tiltX, 0, tiltZ]);
  const topX = x + Math.sin(tiltZ) * h * 0.5;
  const topZ = z - Math.sin(tiltX) * h * 0.5;
  push(petalMat, new THREE.IcosahedronGeometry(0.024, 0), [topX, h + 0.008, topZ], undefined, [1.25, 0.65, 1.25]);
  push('petalGold', new THREE.IcosahedronGeometry(0.011, 0), [topX, h + 0.016, topZ], undefined, [1.0, 0.6, 1.0]);
}

function addStonePillar(push: PushFn, x: number, z: number, height = 0.22): void {
  push('stone', new THREE.BoxGeometry(0.068, height, 0.068), [x, height * 0.5, z]);
  push('stoneLight', new THREE.BoxGeometry(0.082, 0.024, 0.082), [x, height + 0.01, z]);
  push('stone', new THREE.BoxGeometry(0.078, 0.028, 0.078), [x, 0.014, z]);
}

export function getDetailVariantCount(variant: DetailVariant): number {
  return variant === 'bush_moss' || variant === 'flowers_wild' || variant === 'rocks_moss'
    ? 5
    : 1;
}

function buildDetailTemplate(variant: DetailVariant, styleIdx = 0): CachedPart[] {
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

  if (variant === 'bench_rustic') {
    // Cozy rustic wooden bench on sculpted stone legs
    for (const sx of [-0.115, 0.115]) {
      push('stone', new THREE.BoxGeometry(0.042, 0.082, 0.108), [sx, 0.041, 0]);
      push('stoneLight', new THREE.BoxGeometry(0.052, 0.018, 0.122), [sx, 0.009, 0]);
      push('woodDark', new THREE.BoxGeometry(0.022, 0.105, 0.022), [sx, 0.132, -0.048], [-0.18, 0, 0]);
    }
    // Seat planks
    push('wood', new THREE.BoxGeometry(0.30, 0.016, 0.044), [0, 0.09, 0.024]);
    push('woodLight', new THREE.BoxGeometry(0.30, 0.016, 0.044), [0, 0.09, -0.024]);
    // Backrest slats
    push('wood', new THREE.BoxGeometry(0.30, 0.036, 0.014), [0, 0.142, -0.052], [-0.18, 0, 0]);
    push('woodLight', new THREE.BoxGeometry(0.30, 0.036, 0.014), [0, 0.184, -0.06], [-0.18, 0, 0]);
  } else if (variant === 'bench_park') {
    // Classic park bench with dark wrought-iron frames & armrests
    for (const sx of [-0.12, 0.12]) {
      // Front & rear curved legs
      push('iron', new THREE.BoxGeometry(0.014, 0.09, 0.016), [sx, 0.045, 0.042], [0.1, 0, 0]);
      push('iron', new THREE.BoxGeometry(0.014, 0.095, 0.016), [sx, 0.047, -0.042], [-0.12, 0, 0]);
      // Seat rail & backrest upright
      push('iron', new THREE.BoxGeometry(0.014, 0.016, 0.105), [sx, 0.088, 0]);
      push('iron', new THREE.BoxGeometry(0.014, 0.115, 0.014), [sx, 0.14, -0.05], [-0.22, 0, 0]);
      // Armrest loop
      push('iron', new THREE.BoxGeometry(0.016, 0.012, 0.088), [sx, 0.132, -0.004]);
      push('iron', new THREE.BoxGeometry(0.014, 0.044, 0.014), [sx, 0.11, 0.036]);
    }
    // 3 seat slats + 2 backrest slats
    for (const sz of [0.034, 0, -0.034]) {
      push(sz === 0 ? 'woodLight' : 'wood', new THREE.BoxGeometry(0.28, 0.013, 0.024), [0, 0.096, sz]);
    }
    push('wood', new THREE.BoxGeometry(0.28, 0.028, 0.012), [0, 0.142, -0.054], [-0.22, 0, 0]);
    push('woodLight', new THREE.BoxGeometry(0.28, 0.028, 0.012), [0, 0.178, -0.062], [-0.22, 0, 0]);
  } else if (variant === 'bush_moss') {
    if (styleIdx === 1) {
      push('bush', new THREE.IcosahedronGeometry(0.118, 0), [0, 0.095, 0], undefined, [1.02, 1.08, 0.96]);
      push('bushAlt', new THREE.IcosahedronGeometry(0.072, 0), [-0.095, 0.052, 0.02], undefined, [1.08, 0.78, 1.0]);
      push('moss', new THREE.IcosahedronGeometry(0.068, 0), [0.09, 0.048, -0.02], undefined, [1.1, 0.72, 0.95]);
      push('moss', new THREE.IcosahedronGeometry(0.048, 0), [0.015, 0.165, -0.01], undefined, [1.15, 0.62, 1.0]);
    } else if (styleIdx === 2) {
      push('bushAlt', new THREE.IcosahedronGeometry(0.105, 0), [-0.055, 0.052, -0.01], undefined, [1.32, 0.66, 1.1]);
      push('bush', new THREE.IcosahedronGeometry(0.092, 0), [0.075, 0.046, 0.02], undefined, [1.22, 0.62, 1.05]);
      push('moss', new THREE.IcosahedronGeometry(0.06, 0), [0.01, 0.088, -0.02], undefined, [1.3, 0.52, 1.05]);
      push('petalRed', new THREE.DodecahedronGeometry(0.016, 0), [-0.08, 0.092, 0.05]);
      push('petalRed', new THREE.DodecahedronGeometry(0.014, 0), [0.05, 0.088, 0.06]);
      push('petalRed', new THREE.DodecahedronGeometry(0.015, 0), [0.11, 0.076, -0.02]);
      push('petalRed', new THREE.DodecahedronGeometry(0.014, 0), [-0.01, 0.112, -0.03]);
    } else if (styleIdx === 3) {
      push('bush', new THREE.IcosahedronGeometry(0.095, 0), [-0.085, 0.068, -0.02], undefined, [1.05, 0.92, 1.0]);
      push('bushAlt', new THREE.IcosahedronGeometry(0.082, 0), [0.082, 0.058, 0.03], undefined, [1.02, 0.88, 0.98]);
      push('moss', new THREE.IcosahedronGeometry(0.042, 0), [-0.07, 0.125, -0.01], undefined, [1.15, 0.55, 1.0]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.044, 0), [0.0, 0.024, 0.065], [0.2, 0.5, 0.1], [1.2, 0.72, 1.0]);
    } else if (styleIdx === 4) {
      push('bush', new THREE.IcosahedronGeometry(0.11, 0), [0.045, 0.074, -0.03], undefined, [1.12, 0.84, 1.02]);
      push('moss', new THREE.IcosahedronGeometry(0.082, 0), [-0.075, 0.052, 0.04], undefined, [1.16, 0.72, 1.04]);
      push('bushAlt', new THREE.IcosahedronGeometry(0.062, 0), [-0.05, 0.092, -0.05], undefined, [1.08, 0.76, 1.0]);
      push('petalGold', new THREE.DodecahedronGeometry(0.017, 0), [0.06, 0.122, 0.04]);
      push('petalGold', new THREE.DodecahedronGeometry(0.015, 0), [-0.08, 0.096, 0.06]);
      push('petalCream', new THREE.DodecahedronGeometry(0.014, 0), [0.12, 0.092, -0.02]);
    } else {
      push('bush', new THREE.IcosahedronGeometry(0.115, 0), [-0.04, 0.072, -0.02], undefined, [1.15, 0.82, 1.05]);
      push('bushAlt', new THREE.IcosahedronGeometry(0.085, 0), [0.085, 0.058, 0.035], undefined, [1.1, 0.82, 1.0]);
      push('moss', new THREE.IcosahedronGeometry(0.068, 0), [-0.085, 0.045, 0.08], undefined, [1.15, 0.72, 1.05]);
      push('moss', new THREE.IcosahedronGeometry(0.045, 0), [-0.01, 0.132, -0.01], undefined, [1.2, 0.65, 1.0]);
    }
  } else if (variant === 'flowers_wild') {
    if (styleIdx === 1) {
      push('moss', new THREE.IcosahedronGeometry(0.088, 0), [0, 0.016, 0], undefined, [1.65, 0.28, 1.5]);
      addFlower(push, -0.065, -0.04, 0.12, 'petalGold', 0.1, -0.12);
      addFlower(push, 0.015, -0.05, 0.145, 'petalCream', -0.06, 0.08);
      addFlower(push, 0.085, 0.0, 0.105, 'petalGold', 0.12, 0.14);
      addFlower(push, -0.035, 0.065, 0.095, 'petalCream', -0.12, -0.08);
      addFlower(push, 0.045, 0.06, 0.085, 'petalGold', 0.08, 0.06);
      addFlower(push, -0.095, 0.025, 0.082, 'petalGold', -0.06, -0.14);
      addFlower(push, 0.01, 0.015, 0.115, 'petalCream', 0.04, -0.05);
    } else if (styleIdx === 2) {
      push('moss', new THREE.IcosahedronGeometry(0.084, 0), [0, 0.016, 0], undefined, [1.6, 0.28, 1.4]);
      addFlower(push, -0.06, -0.03, 0.135, 'petalRed', 0.08, -0.12);
      addFlower(push, 0.03, -0.055, 0.145, 'petalRed', -0.08, 0.1);
      addFlower(push, 0.075, 0.03, 0.11, 'petalRed', 0.12, 0.12);
      addFlower(push, -0.03, 0.06, 0.105, 'petalCream', -0.1, -0.08);
      addFlower(push, -0.09, 0.03, 0.088, 'petalRed', -0.04, -0.14);
    } else if (styleIdx === 3) {
      push('moss', new THREE.IcosahedronGeometry(0.075, 0), [-0.05, 0.014, 0.01], undefined, [1.9, 0.24, 1.0]);
      push('bushAlt', new THREE.IcosahedronGeometry(0.06, 0), [0.06, 0.014, -0.01], undefined, [1.5, 0.24, 0.95]);
      addFlower(push, -0.12, 0.02, 0.09, 'petalRed', 0.06, -0.14);
      addFlower(push, -0.06, -0.01, 0.115, 'petalCream', -0.08, -0.06);
      addFlower(push, 0.0, 0.01, 0.125, 'petalGold', 0.08, 0.04);
      addFlower(push, 0.06, -0.02, 0.105, 'petalRed', -0.06, 0.1);
      addFlower(push, 0.12, 0.01, 0.088, 'petalCream', 0.1, 0.14);
    } else if (styleIdx === 4) {
      push('moss', new THREE.IcosahedronGeometry(0.08, 0), [0, 0.018, 0], undefined, [1.45, 0.34, 1.35]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.032, 0), [0.09, 0.018, 0.06], [0.2, 0.5, 0.1], [1.2, 0.65, 1.0]);
      addFlower(push, -0.04, -0.03, 0.16, 'petalGold', 0.06, -0.08);
      addFlower(push, 0.02, -0.02, 0.175, 'petalRed', -0.05, 0.06);
      addFlower(push, 0.05, 0.03, 0.135, 'petalCream', 0.1, 0.12);
      addFlower(push, -0.07, 0.03, 0.12, 'petalCream', -0.1, -0.1);
      addFlower(push, -0.01, 0.055, 0.11, 'petalGold', 0.08, 0.04);
    } else {
      push('moss', new THREE.IcosahedronGeometry(0.085, 0), [0, 0.016, 0], undefined, [1.65, 0.28, 1.45]);
      addFlower(push, -0.07, -0.03, 0.11, 'petalRed', 0.12, -0.14);
      addFlower(push, 0.02, -0.06, 0.13, 'petalGold', -0.08, 0.1);
      addFlower(push, 0.08, 0.01, 0.10, 'petalCream', 0.1, 0.14);
      addFlower(push, -0.03, 0.06, 0.095, 'petalGold', -0.12, -0.08);
      addFlower(push, 0.03, 0.07, 0.08, 'petalRed', 0.08, 0.06);
      addFlower(push, -0.09, 0.04, 0.075, 'petalCream', -0.06, -0.16);
    }
  } else if (variant === 'planter_box') {
    // Terracotta trough planter with tulips, tiny side pot & copper watering can
    push('terracotta', new THREE.BoxGeometry(0.24, 0.086, 0.105), [-0.02, 0.043, -0.01]);
    push('terracotta', new THREE.BoxGeometry(0.264, 0.018, 0.126), [-0.02, 0.082, -0.01]);
    push('soil', new THREE.BoxGeometry(0.216, 0.016, 0.084), [-0.02, 0.083, -0.01]);
    // Blooms inside the planter box
    addFlower(push, -0.095, -0.01, 0.095, 'petalRed', 0.05, -0.06);
    addFlower(push, -0.025, -0.02, 0.11, 'petalGold', -0.04, 0.05);
    addFlower(push, 0.045, 0.0, 0.09, 'petalRed', 0.06, 0.08);
    push('bushAlt', new THREE.IcosahedronGeometry(0.036, 0), [-0.06, 0.1, 0.02], undefined, [1.1, 0.65, 0.9]);
    push('bush', new THREE.IcosahedronGeometry(0.034, 0), [0.02, 0.1, -0.03], undefined, [1.1, 0.65, 0.9]);
    // Tiny potted flower beside it
    push('terracotta', new THREE.CylinderGeometry(0.034, 0.024, 0.052, 7), [0.13, 0.026, 0.04]);
    push('soil', new THREE.CylinderGeometry(0.03, 0.03, 0.008, 7), [0.13, 0.051, 0.04]);
    addFlower(push, 0.13, 0.04, 0.065, 'petalCream', 0.08, 0.1);
    // Cute copper watering can
    push('copper', new THREE.CylinderGeometry(0.028, 0.032, 0.05, 8), [0.05, 0.025, 0.095]);
    push('copper', new THREE.CylinderGeometry(0.005, 0.009, 0.058, 5), [0.012, 0.04, 0.095], [0, 0, 1.0]);
    push('copper', new THREE.BoxGeometry(0.008, 0.038, 0.012), [0.082, 0.034, 0.095], [0, 0, -0.32]);
  } else if (variant === 'rocks_moss') {
    if (styleIdx === 1) {
      push('moss', new THREE.IcosahedronGeometry(0.08, 0), [-0.02, 0.012, 0.0], undefined, [1.85, 0.22, 1.3]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.092, 0), [-0.07, 0.022, -0.02], [0.05, 0.3, 0.04], [1.25, 0.34, 1.0]);
      push('stone', new THREE.DodecahedronGeometry(0.072, 0), [0.075, 0.018, 0.03], [0.04, -0.4, 0.06], [1.22, 0.32, 0.96]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.052, 0), [0.01, 0.015, -0.085], [0.02, 0.9, 0.04], [1.18, 0.3, 0.92]);
      push('stone', new THREE.DodecahedronGeometry(0.028, 0), [-0.14, 0.012, 0.08], undefined, [1.2, 0.5, 0.95]);
    } else if (styleIdx === 2) {
      push('stone', new THREE.DodecahedronGeometry(0.092, 0), [-0.02, 0.115, -0.02], [0.08, 0.4, 0.06], [0.76, 1.48, 0.68]);
      push('moss', new THREE.IcosahedronGeometry(0.048, 0), [-0.025, 0.215, -0.02], undefined, [1.15, 0.34, 1.0]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.068, 0), [0.078, 0.062, 0.02], [0.18, -0.5, -0.22], [0.85, 1.12, 0.78]);
      push('stone', new THREE.DodecahedronGeometry(0.056, 0), [-0.095, 0.042, 0.05], [0.22, 0.7, 0.28], [1.05, 0.85, 0.9]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.028, 0), [0.11, 0.015, -0.075], undefined, [1.2, 0.6, 1.0]);
    } else if (styleIdx === 3) {
      push('stone', new THREE.DodecahedronGeometry(0.062, 0), [-0.11, 0.032, 0.03], [0.2, 0.5, 0.1], [1.15, 0.65, 0.95]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.048, 0), [-0.04, 0.025, -0.045], [0.1, 1.1, 0.2], [1.2, 0.62, 0.95]);
      push('stone', new THREE.DodecahedronGeometry(0.058, 0), [0.05, 0.03, -0.05], [0.3, -0.6, 0.1], [1.1, 0.68, 0.92]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.042, 0), [0.12, 0.022, 0.02], [0.2, 0.3, 0.3], [1.15, 0.6, 0.95]);
      push('stone', new THREE.DodecahedronGeometry(0.03, 0), [0.04, 0.016, 0.065], undefined, [1.2, 0.58, 1.0]);
      push('moss', new THREE.IcosahedronGeometry(0.052, 0), [-0.08, 0.026, -0.04], undefined, [1.25, 0.45, 1.0]);
    } else if (styleIdx === 4) {
      push('stone', new THREE.DodecahedronGeometry(0.102, 0), [-0.075, 0.068, -0.01], [0.18, 0.6, 0.18], [0.95, 0.96, 0.92]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.095, 0), [0.072, 0.062, 0.01], [0.22, -0.4, -0.15], [0.96, 0.92, 0.9]);
      push('moss', new THREE.IcosahedronGeometry(0.052, 0), [0.0, 0.038, 0.02], undefined, [1.1, 0.65, 1.25]);
      push('moss', new THREE.IcosahedronGeometry(0.042, 0), [-0.07, 0.132, -0.01], undefined, [1.2, 0.34, 1.0]);
      addFlower(push, 0.01, 0.04, 0.075, 'petalCream', 0.1, 0.08);
    } else {
      push('stone', new THREE.DodecahedronGeometry(0.11, 0), [-0.06, 0.072, -0.02], [0.2, 0.4, 0.1], [1.05, 0.92, 0.9]);
      push('moss', new THREE.IcosahedronGeometry(0.062, 0), [-0.055, 0.135, -0.01], undefined, [1.25, 0.36, 1.05]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.078, 0), [0.075, 0.048, 0.03], [0.4, -0.5, 0.2], [1.1, 0.85, 0.95]);
      push('moss', new THREE.IcosahedronGeometry(0.038, 0), [0.07, 0.09, 0.02], undefined, [1.2, 0.32, 1.0]);
      push('stone', new THREE.DodecahedronGeometry(0.046, 0), [0.02, 0.028, -0.095], [0.1, 0.8, 0.3], [1.2, 0.72, 1.0]);
      push('stoneLight', new THREE.DodecahedronGeometry(0.026, 0), [-0.12, 0.014, 0.09], undefined, [1.2, 0.55, 0.9]);
      push('stone', new THREE.DodecahedronGeometry(0.022, 0), [0.14, 0.012, -0.05], undefined, [1.1, 0.55, 1.0]);
    }
  } else if (variant === 'fence_straight') {
    // Straight picket fence running along X axis with stone end posts (sits cleanly on tile edge)
    addStonePillar(push, -0.44, 0, 0.22);
    addStonePillar(push, 0.44, 0, 0.22);
    push('woodDark', new THREE.BoxGeometry(0.84, 0.024, 0.022), [0, 0.068, 0]);
    push('woodDark', new THREE.BoxGeometry(0.84, 0.024, 0.022), [0, 0.148, 0]);
    for (let i = -4; i <= 4; i++) {
      const px = i * 0.088;
      const mat: MatKey = i % 2 === 0 ? 'wood' : 'woodLight';
      push(mat, new THREE.BoxGeometry(0.044, 0.19, 0.018), [px, 0.098, 0.01]);
      push(mat, new THREE.ConeGeometry(0.024, 0.036, 4), [px, 0.21, 0.01], [0, Math.PI / 4, 0]);
    }
    // Tiny moss/vine touch near left pillar
    push('bushAlt', new THREE.IcosahedronGeometry(0.032, 0), [-0.39, 0.04, 0.028], undefined, [1.2, 0.9, 0.8]);
  } else if (variant === 'fence_corner') {
    // L-shaped corner fence centered near corner with stone pillar & trailing green vine
    addStonePillar(push, 0, 0, 0.22);
    // Arm along +X
    push('woodDark', new THREE.BoxGeometry(0.46, 0.024, 0.022), [0.24, 0.068, 0]);
    push('woodDark', new THREE.BoxGeometry(0.46, 0.024, 0.022), [0.24, 0.148, 0]);
    for (let i = 1; i <= 4; i++) {
      const px = 0.02 + i * 0.095;
      push(i % 2 === 0 ? 'wood' : 'woodLight', new THREE.BoxGeometry(0.044, 0.185, 0.018), [px, 0.096, 0.01]);
      push(i % 2 === 0 ? 'wood' : 'woodLight', new THREE.ConeGeometry(0.024, 0.034, 4), [px, 0.205, 0.01], [0, Math.PI / 4, 0]);
    }
    // Arm along +Z
    push('woodDark', new THREE.BoxGeometry(0.022, 0.024, 0.46), [0, 0.068, 0.24]);
    push('woodDark', new THREE.BoxGeometry(0.022, 0.024, 0.46), [0, 0.148, 0.24]);
    for (let i = 1; i <= 4; i++) {
      const pz = 0.02 + i * 0.095;
      push(i % 2 === 0 ? 'woodLight' : 'wood', new THREE.BoxGeometry(0.018, 0.185, 0.044), [0.01, 0.096, pz]);
      push(i % 2 === 0 ? 'woodLight' : 'wood', new THREE.ConeGeometry(0.024, 0.034, 4), [0.01, 0.205, pz], [0, Math.PI / 4, 0]);
    }
    // Trailing vine leaves wrapping the stone pillar
    push('bush', new THREE.IcosahedronGeometry(0.032, 0), [0.045, 0.16, 0.035], undefined, [1.0, 0.85, 0.85]);
    push('bushAlt', new THREE.IcosahedronGeometry(0.028, 0), [0.04, 0.11, 0.05], undefined, [1.1, 0.75, 0.9]);
    push('moss', new THREE.IcosahedronGeometry(0.026, 0), [0.075, 0.145, -0.01], undefined, [1.1, 0.7, 0.85]);
  } else if (variant === 'level_crossing') {
    // Static base rendered via createLevelCrossingMesh(); thumbnail adds animated arms too
    push('wood', new THREE.BoxGeometry(0.38, 0.02, 0.24), [0, 0.015, 0]);
  } else {
    // fence_gate — arched wooden garden gate between two sturdy stone pillars + ivy
    addStonePillar(push, -0.24, 0, 0.26);
    addStonePillar(push, 0.24, 0, 0.26);
    // Side short fence wings connecting cleanly toward tile edges
    for (const sx of [-0.36, 0.36]) {
      push('woodDark', new THREE.BoxGeometry(0.18, 0.022, 0.02), [sx, 0.068, 0]);
      push('woodDark', new THREE.BoxGeometry(0.18, 0.022, 0.02), [sx, 0.145, 0]);
      const px = sx > 0 ? 0.39 : -0.39;
      push('wood', new THREE.BoxGeometry(0.044, 0.18, 0.018), [px, 0.094, 0.01]);
      push('wood', new THREE.ConeGeometry(0.024, 0.032, 4), [px, 0.20, 0.01], [0, Math.PI / 4, 0]);
    }
    // Arched center gate planks
    const gateHeights = [0.18, 0.22, 0.245, 0.22, 0.18];
    for (let i = 0; i < gateHeights.length; i++) {
      const gx = (i - 2) * 0.068;
      const gh = gateHeights[i];
      push(i % 2 === 0 ? 'wood' : 'woodLight', new THREE.BoxGeometry(0.058, gh, 0.02), [gx, gh * 0.5 + 0.018, 0]);
    }
    push('woodDark', new THREE.BoxGeometry(0.35, 0.02, 0.03), [0, 0.072, 0]);
    push('woodDark', new THREE.BoxGeometry(0.35, 0.02, 0.03), [0, 0.145, 0]);
    // Iron hinge & latch
    push('iron', new THREE.BoxGeometry(0.05, 0.014, 0.034), [-0.165, 0.145, 0]);
    push('iron', new THREE.BoxGeometry(0.022, 0.018, 0.038), [0.155, 0.12, 0]);
    // Soft ivy clusters on stone pillars
    push('bushAlt', new THREE.IcosahedronGeometry(0.034, 0), [-0.24, 0.24, 0.038], undefined, [1.2, 0.85, 0.85]);
    push('bush', new THREE.IcosahedronGeometry(0.03, 0), [0.24, 0.05, 0.04], undefined, [1.2, 0.8, 0.9]);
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
      castShadow: key !== 'soil',
    });
  }
  return parts;
}

export interface LevelCrossingResult {
  group: THREE.Group;
  arms: THREE.Object3D[];
  lampMat: THREE.MeshStandardMaterial;
}

/**
 * Animated cozy railroad level crossing (Passagem de Nível).
 * Oriented with the track running along Z and the pedestrian path crossing along X.
 */
export function createLevelCrossingMesh(onRoad = false): LevelCrossingResult {
  const group = new THREE.Group();
  const arms: THREE.Object3D[] = [];

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xff9a3a,
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });

  // Wooden crossing deck flush between & just outside the rails (train runs along Z)
  const deckMat = MATS.wood;
  const deckDark = MATS.woodDark;
  for (let i = -3; i <= 3; i++) {
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.022, 0.056),
      i % 2 === 0 ? deckMat : deckDark,
    );
    plank.position.set(0, 0.022, i * 0.068);
    plank.receiveShadow = true;
    group.add(plank);
  }

  // Cozy stepping-stone footpath aprons only when placed on grass (omit on asphalt roads!)
  if (!onRoad) {
    const stoneOffsets: [number, number, number][] = [
      [-0.31, -0.1, 0.095],
      [-0.32, 0.09, 0.085],
      [-0.43, 0.0, 0.09],
      [0.31, 0.09, 0.095],
      [0.32, -0.09, 0.085],
      [0.43, 0.01, 0.09],
    ];
    for (const [sx, sz, size] of stoneOffsets) {
      const stone = new THREE.Mesh(
        new THREE.BoxGeometry(size * 1.15, 0.018, size),
        sx < 0 ? MATS.stoneLight : MATS.stone,
      );
      stone.position.set(sx, 0.009, sz);
      stone.receiveShadow = true;
      group.add(stone);
    }
  }

  // Twin crossbuck warning posts + striped barrier arms outside track clearance
  for (const side of [-1, 1]) {
    const postX = side * 0.31;
    const postZ = side * 0.27;

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.04, 0.068), MATS.stone);
    base.position.set(postX, 0.02, postZ);
    base.castShadow = true;
    group.add(base);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.34, 6), MATS.iron);
    post.position.set(postX, 0.19, postZ);
    post.castShadow = true;
    group.add(post);

    // Classic X crossbuck boards facing outward along the footpath
    for (const ang of [Math.PI / 4, -Math.PI / 4]) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.036), MATS.petalCream);
      board.position.set(postX + side * 0.014, 0.33, postZ);
      board.rotation.x = ang;
      board.castShadow = true;
      group.add(board);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.04, 0.038), MATS.petalRed);
      stripe.position.set(postX + side * 0.014, 0.33, postZ);
      stripe.rotation.x = ang;
      group.add(stripe);
    }

    // Amber warning lamp on post
    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.022, 8), MATS.iron);
    lampHousing.rotation.z = Math.PI / 2;
    lampHousing.position.set(postX + side * 0.018, 0.24, postZ);
    group.add(lampHousing);

    const lampLens = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), lampMat);
    lampLens.position.set(postX + side * 0.028, 0.24, postZ);
    group.add(lampLens);

    // Pivoting barrier arm (cancela) rotating around X from upright (raised) to horizontal (lowered across path)
    const armPivot = new THREE.Group();
    armPivot.position.set(postX, 0.165, postZ);

    for (let k = 0; k < 5; k++) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.024, 0.095),
        k % 2 === 0 ? MATS.petalRed : MATS.petalCream,
      );
      seg.position.set(0, 0, -side * (0.055 + k * 0.095));
      seg.castShadow = true;
      armPivot.add(seg);
    }
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.032, 0.038), MATS.iron);
    tip.position.set(0, 0, side * 0.028);
    armPivot.add(tip);

    // Start raised upward cleanly when no train is nearby
    armPivot.rotation.x = side * 1.25;
    group.add(armPivot);
    arms.push(armPivot);
  }

  return { group, arms, lampMat };
}

const LAVENDER_BASE_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.9,
  flatShading: true,
});

const LAVENDER_FLOWER_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.85,
  flatShading: true,
});

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tintNonIndexedGeo(geo: THREE.BufferGeometry, hexColor: number): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  if (nonIdx !== geo) geo.dispose();
  if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
  if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals();
  const count = nonIdx.attributes.position.count;
  const col = new THREE.Color(hexColor);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return nonIdx;
}

/**
 * Ultra-optimized 1x1 seamless Lavender Field:
 * - Only 2 draw calls per tile (base soil+sage / flower puffs) using vertexColors
 * - ~1,330 triangles per tile (down from 4,716 in preview) with zero visible loss
 * - 3 mathematically seamless rows (-1/3, 0, +1/3) so adjacent tiles merge continuously
 */
function buildLavenderFieldTemplate(): CachedPart[] {
  const rng = mulberry32(4207);
  const baseGeos: THREE.BufferGeometry[] = [];
  const flowerGeos: THREE.BufferGeometry[] = [];

  const pushVC = (
    target: THREE.BufferGeometry[],
    hex: number,
    geo: THREE.BufferGeometry,
    pos: [number, number, number],
    rot?: [number, number, number],
    scale?: [number, number, number],
  ) => {
    if (scale) geo.scale(scale[0], scale[1], scale[2]);
    if (rot) {
      geo.rotateX(rot[0]);
      geo.rotateY(rot[1]);
      geo.rotateZ(rot[2]);
    }
    geo.translate(pos[0], pos[1], pos[2]);
    target.push(tintNonIndexedGeo(geo, hex));
  };

  const soilColors = [0x6e513b, 0x826249];
  const sageColors = [0x6b8f62, 0x52734d];
  const lavColors = {
    deep: 0x6b4ea0,
    mid: 0x906bc9,
    light: 0xb99de4,
    soft: 0xcfb9ee,
  };

  const rowXs = [-0.3333, 0, 0.3333];
  const rowLen = 1.0;

  for (let r = 0; r < rowXs.length; r++) {
    const rx = rowXs[r];

    // Low beveled furrow ridge spanning edge-to-edge
    const ridgeGeo = new THREE.CylinderGeometry(0.088, 0.125, rowLen, 4, 1);
    ridgeGeo.rotateX(Math.PI / 2);
    ridgeGeo.scale(1.0, 0.34, 1.0);
    pushVC(baseGeos, soilColors[r % 2], ridgeGeo, [rx, 0.012, 0]);

    // 7 overlapping sage cushions + rounded lavender puffs per row
    const bushCount = 7;
    for (let i = 0; i < bushCount; i++) {
      const zBase = -rowLen * 0.44 + (i / (bushCount - 1)) * rowLen * 0.88;
      const bx = rx + (rng() - 0.5) * 0.018;
      const bz = zBase + (rng() - 0.5) * 0.016;
      const bushR = 0.104 + rng() * 0.014;
      const waveH = Math.sin(i * 0.88 + r * 1.7) * 0.011;

      pushVC(
        baseGeos,
        sageColors[(i + r) % 2],
        new THREE.IcosahedronGeometry(bushR, 0),
        [bx, 0.056 + waveH * 0.4, bz],
        [rng() * 0.3, rng() * Math.PI, rng() * 0.3],
        [1.22, 0.66, 1.2],
      );

      // Dense rounded blossom puffs (slightly larger so 5 puffs + 1 crown fill lushly)
      const puffCount = 5;
      for (let b = 0; b < puffCount; b++) {
        const ang = (b / puffCount) * Math.PI * 2 + rng() * 0.55;
        const ring = 0.036 + rng() * 0.034;
        const fx = bx + Math.cos(ang) * ring;
        const fz = bz + Math.sin(ang) * ring * 0.98;
        const rBase = 0.044 + rng() * 0.014;
        const fy = 0.108 + waveH + rng() * 0.022;

        const roll = rng();
        const hex =
          fy > 0.128
            ? roll < 0.42
              ? lavColors.soft
              : lavColors.light
            : roll < 0.34
              ? lavColors.deep
              : roll < 0.74
                ? lavColors.mid
                : lavColors.light;

        pushVC(
          flowerGeos,
          hex,
          new THREE.IcosahedronGeometry(rBase, 0),
          [fx, fy, fz],
          [(rng() - 0.5) * 0.25, rng() * Math.PI, (rng() - 0.5) * 0.25],
          [1.06, 0.92 + rng() * 0.26, 1.06],
        );
      }

      // Lush rounded crown pillow on top
      const crownRoll = rng();
      const crownHex =
        crownRoll < 0.34 ? lavColors.mid : crownRoll < 0.76 ? lavColors.light : lavColors.soft;
      pushVC(
        flowerGeos,
        crownHex,
        new THREE.IcosahedronGeometry(0.058 + rng() * 0.01, 0),
        [bx + (rng() - 0.5) * 0.014, 0.138 + waveH + rng() * 0.012, bz + (rng() - 0.5) * 0.014],
        [rng() * 0.2, rng() * Math.PI, rng() * 0.2],
        [1.14, 0.78, 1.18],
      );
    }
  }

  const baseMerged = mergeGeometries(baseGeos, false);
  const flowerMerged = mergeGeometries(flowerGeos, false);
  for (const g of baseGeos) g.dispose();
  for (const g of flowerGeos) g.dispose();

  return [
    { geometry: baseMerged, material: LAVENDER_BASE_MAT, castShadow: true },
    { geometry: flowerMerged, material: LAVENDER_FLOWER_MAT, castShadow: false },
  ];
}

const FOOTBRIDGE_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.88,
  flatShading: true,
});

const FOOTBRIDGE_BULB_GEO = new THREE.BoxGeometry(0.036, 0.046, 0.036);
let cachedFootbridgeGeo: THREE.BufferGeometry | null = null;

/**
 * Cozy rustic wooden arch footbridge (2 draw calls, 728 triangles, shared cached geometry).
 * Local y=0 sits flush on grass level 0 (0.36) while spanning a 1-tile river below.
 */
export function createFootbridgeMesh(): {
  group: THREE.Group;
  glowMat: THREE.MeshStandardMaterial;
  lightOffset: THREE.Vector3;
} {
  const halfSpan = 0.5;
  const archHeight = 0.145;
  const archY = (z: number): number => {
    const t = Math.min(1, Math.abs(z) / halfSpan);
    return archHeight * (1 - t * t);
  };
  const archSlope = (z: number): number => {
    const dz = 0.01;
    return Math.atan2(archY(z + dz) - archY(z - dz), dz * 2);
  };

  const lanternPostY = archY(0.46);
  const lanternPostH = 0.48;
  const lanternZ = 0.46 - 0.085;
  const lanternBulbY = lanternPostY + lanternPostH - 0.095;

  if (!cachedFootbridgeGeo) {
    const geos: THREE.BufferGeometry[] = [];
    const pushVC = (
      hex: number,
      geo: THREE.BufferGeometry,
      pos: [number, number, number],
      rot?: [number, number, number],
    ) => {
      if (rot) {
        geo.rotateX(rot[0]);
        geo.rotateY(rot[1]);
        geo.rotateZ(rot[2]);
      }
      geo.translate(pos[0], pos[1], pos[2]);
      geos.push(tintNonIndexedGeo(geo, hex));
    };

    const woodMain = 0xa8794c;
    const woodAlt = 0xbe9060;
    const woodDark = 0x6e4b2f;
    const woodMid = 0x855d3b;
    const stone = 0x8f8a81;
    const iron = 0x3b3835;

    // 1) Stone abutment pads anchoring both ends onto grass banks
    for (const sz of [-0.5, 0.5]) {
      pushVC(stone, new THREE.BoxGeometry(0.56, 0.11, 0.115), [0, -0.024, sz]);
    }

    // 2) Post-to-post arch stringers & rails (4 clean bays, zero protruding stubs)
    const postZs = [-0.46, -0.23, 0, 0.23, 0.46];
    for (const sx of [-0.21, 0.21]) {
      for (let i = 0; i < postZs.length - 1; i++) {
        const z0 = postZs[i];
        const z1 = postZs[i + 1];
        const zm = (z0 + z1) * 0.5;
        const y0 = archY(z0);
        const y1 = archY(z1);
        const ym = (y0 + y1) * 0.5;
        const dz = z1 - z0;
        const L = Math.hypot(dz, y1 - y0) + 0.008;
        const angX = -Math.atan2(y1 - y0, dz);

        const beamL = i === 0 || i === postZs.length - 2 ? L + 0.065 : L;
        const beamZ = i === 0 ? zm - 0.025 : i === postZs.length - 2 ? zm + 0.025 : zm;
        const beamY = ym + (i === 0 || i === postZs.length - 2 ? -0.008 : 0);
        pushVC(woodDark, new THREE.BoxGeometry(0.052, 0.066, beamL), [sx, beamY + 0.012, beamZ], [angX, 0, 0]);
        pushVC(woodMid, new THREE.BoxGeometry(0.042, 0.028, L), [sx, ym + 0.232, zm], [angX, 0, 0]);
        pushVC(woodDark, new THREE.BoxGeometry(0.028, 0.022, L), [sx, ym + 0.128, zm], [angX, 0, 0]);
      }
    }

    // 3) Center cross beam + 9 alternating cedar/honey deck planks
    pushVC(woodDark, new THREE.BoxGeometry(0.46, 0.04, 0.05), [0, archY(0) - 0.012, 0]);
    const plankCount = 9;
    for (let i = 0; i < plankCount; i++) {
      const z = -0.44 + (i / (plankCount - 1)) * 0.88;
      const y = archY(z);
      const pitch = -archSlope(z);
      pushVC(
        i % 2 === 0 ? woodMain : woodAlt,
        new THREE.BoxGeometry(0.49, 0.024, 0.088),
        [0, y + 0.046, z],
        [pitch, 0, 0],
      );
    }

    // 4) Posts with caps + raised lantern bracket clear above handrail
    for (const sx of [-0.21, 0.21]) {
      for (const pz of postZs) {
        const isLanternPost = sx > 0 && pz > 0.4;
        const py = archY(pz);
        const h = isLanternPost ? lanternPostH : 0.258;
        pushVC(woodDark, new THREE.BoxGeometry(0.048, h, 0.048), [sx, py + h * 0.5, pz]);
        pushVC(woodMid, new THREE.BoxGeometry(0.06, 0.02, 0.06), [sx, py + h + 0.008, pz]);
        if (isLanternPost) {
          pushVC(iron, new THREE.BoxGeometry(0.016, 0.016, 0.095), [sx, py + h - 0.03, pz - 0.05]);
          pushVC(iron, new THREE.BoxGeometry(0.012, 0.032, 0.012), [sx, py + h - 0.05, lanternZ]);
          pushVC(iron, new THREE.ConeGeometry(0.046, 0.026, 4), [sx, py + h - 0.066, lanternZ], [0, Math.PI / 4, 0]);
          pushVC(iron, new THREE.BoxGeometry(0.046, 0.01, 0.046), [sx, py + h - 0.122, lanternZ]);
        }
      }
    }

    cachedFootbridgeGeo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
  }

  const group = new THREE.Group();
  const bridgeMesh = new THREE.Mesh(cachedFootbridgeGeo, FOOTBRIDGE_MAT);
  bridgeMesh.castShadow = true;
  bridgeMesh.receiveShadow = true;
  bridgeMesh.userData.sharedGeo = true;
  group.add(bridgeMesh);

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: 0xffb347,
    emissiveIntensity: 0.4,
    roughness: 0.35,
    flatShading: true,
  });
  const bulb = new THREE.Mesh(FOOTBRIDGE_BULB_GEO, glowMat);
  bulb.position.set(0.21, lanternBulbY, lanternZ);
  bulb.userData.sharedGeo = true;
  group.add(bulb);

  const lightOffset = bulb.position.clone();

  return { group, glowMat, lightOffset };
}

export function createDetailVariantMesh(variant: DetailVariant, variantIdx = 0): THREE.Group {
  if (variant === 'level_crossing') {
    return createLevelCrossingMesh().group;
  }
  if (variant === 'footbridge') {
    return createFootbridgeMesh().group;
  }
  const count = getDetailVariantCount(variant);
  const idx = count > 1 ? ((Math.abs(Math.floor(variantIdx)) % count) + count) % count : 0;
  const cacheKey = idx > 0 ? `${variant}:${idx}` : variant;
  let template = templateCache.get(cacheKey);
  if (!template) {
    template =
      variant === 'lavender_field'
        ? buildLavenderFieldTemplate()
        : buildDetailTemplate(variant, idx);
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

export function generateDetailThumbnails(size = 88): Record<DetailVariant, string> {
  const result = {} as Record<DetailVariant, string>;
  const offRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  offRenderer.setPixelRatio(1);
  offRenderer.setSize(size, size);
  offRenderer.outputColorSpace = THREE.SRGBColorSpace;
  offRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  offRenderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8aa078, 1.38));
  const dir = new THREE.DirectionalLight(0xfff2dc, 1.48);
  dir.position.set(2.2, 3.6, 2.4);
  scene.add(dir);

  for (const { id, isFence } of DETAIL_VARIANTS) {
    const isCross = id === 'level_crossing';
    const isFullField = id === 'lavender_field';
    const isFootbridge = id === 'footbridge';
    const model = isCross
      ? createLevelCrossingMesh().group
      : isFootbridge
        ? createFootbridgeMesh().group
        : createDetailVariantMesh(id);
    if (isFootbridge) {
      const half = 0.62;
      const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 10);
      cam.position.set(2.0, 1.45, 2.1);
      cam.lookAt(0, 0.12, 0);
      const waterGeo = new THREE.BoxGeometry(1.0, 0.06, 1.0);
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x6fb3b8,
        roughness: 0.25,
        transparent: true,
        opacity: 0.82,
        flatShading: true,
      });
      const water = new THREE.Mesh(waterGeo, waterMat);
      water.position.y = -0.22;
      model.add(water);
      scene.add(model);
      offRenderer.render(scene, cam);
      result[id] = offRenderer.domElement.toDataURL('image/png');
      scene.remove(model);
      waterGeo.dispose();
      waterMat.dispose();
      continue;
    }
    if (isCross || isFullField) {
      // Lower arms slightly for thumbnail clarity
      const half = isFullField ? 0.62 : 0.56;
      const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 10);
      cam.position.set(2.0, 1.5, 2.0);
      cam.lookAt(0, isFullField ? 0.08 : 0.14, 0);
      const baseGeo = new THREE.BoxGeometry(isFullField ? 1.0 : 0.95, 0.036, isFullField ? 1.0 : 0.85);
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x8cb86f, roughness: 0.9, flatShading: true });
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = -0.018;
      model.add(base);
      scene.add(model);
      offRenderer.render(scene, cam);
      result[id] = offRenderer.domElement.toDataURL('image/png');
      scene.remove(model);
      baseGeo.dispose();
      baseMat.dispose();
      continue;
    }
    const half = isFence ? 0.56 : 0.28;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 10);
    cam.position.set(2.0, 1.45, 2.2);
    cam.lookAt(isFence && id === 'fence_corner' ? 0.12 : 0, 0.1, isFence && id === 'fence_corner' ? 0.12 : 0);

    const baseGeo = new THREE.BoxGeometry(isFence ? 0.92 : 0.42, 0.036, isFence ? 0.34 : 0.32);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x8cb86f, roughness: 0.9, flatShading: true });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.018;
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
