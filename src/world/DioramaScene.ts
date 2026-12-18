import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_DIRS, TrackNetwork, type DirKey } from './TrackNetwork';
import { TrainSystem } from './TrainSystem';
import { createStationMesh, type StructureKind } from './StationAssets';
import type { WorldStats } from '../systems/CozyScore';

export type PropType = 'tree' | 'lantern' | StructureKind;
export type TileKind =
  | 'water'
  | 'grass'
  | 'hill'
  | 'mountain'
  | 'highland'
  | 'alpine'
  | 'peak'
  | 'summit';

export interface WorldSnapshot {
  terrain: TileKind[][];
  props: { gx: number; gz: number; type: PropType; rotY: number }[];
  tracks: {
    gx: number;
    gz: number;
    level?: number;
    switchBranch: boolean;
    isTunnel?: boolean;
    isBridge?: boolean;
    rampDir?: [number, number];
    openDirs?: DirKey[];
  }[];
  manualRamps?: { gx: number; gz: number; dir: [number, number]; isCorner?: boolean }[];
  summitVariants?: { gx: number; gz: number; variant: number }[];
}

interface TileData {
  gx: number;
  gz: number;
  kind: TileKind;
  elevation: number;
  topY: number;
  mesh: THREE.Mesh;
  snowCap?: THREE.Mesh;
  summitVariant?: number;
  rampDir: [number, number] | null;
  cornerRamp: [number, number] | null;
  rampHighY: number;
  manualRamp: boolean;
  prop?: {
    type: PropType;
    mesh: THREE.Group;
    spawnAge: number;
    phase: number;
    light?: THREE.PointLight;
    glowMat?: THREE.MeshStandardMaterial;
    windowMat?: THREE.MeshStandardMaterial;
    passengers?: THREE.Group[];
    smokePuffs?: THREE.Mesh[];
  };
}

const GRID_SIZE = 16;
const TILE_SIZE = 1;
const HALF = (GRID_SIZE * TILE_SIZE) / 2;
const LEVEL_STEP = 0.56;

export function levelForKind(kind: TileKind): number {
  if (kind === 'water') return 0;
  if (kind === 'grass') return 1;
  if (kind === 'hill') return 2;
  if (kind === 'mountain') return 3;
  if (kind === 'highland') return 4;
  if (kind === 'alpine') return 5;
  if (kind === 'peak') return 6;
  return 7; // decorative sloped snow summit above peak
}

export function elevationForKind(kind: TileKind): number {
  if (kind === 'water') return 0.14;
  const lvl = Math.min(6, levelForKind(kind));
  return 0.36 + (lvl - 1) * LEVEL_STEP;
}

export class DioramaScene {
  public readonly root = new THREE.Group();
  private readonly tiles: TileData[][] = [];
  private readonly tileMeshes: THREE.Mesh[] = [];
  private readonly hoverIndicator: THREE.Mesh;
  private readonly rampPreviewMesh: THREE.Mesh;
  private readonly structurePreviewGroup = new THREE.Group();
  private structurePreviewKind: StructureKind | null = null;
  private readonly tunnelGridHelper: THREE.GridHelper;
  private readonly undergroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.36);
  private tunnelXRayEnabled = false;
  private xrayLevel = 1; // 1 = Nível 0 (0.36), 2 = Nível +1 (0.92), 3 = Nível +2 (1.48)
  private rampPreviewEnabled = false;
  private rampRotStep = 0;
  private lastHoveredTile: TileData | null = null;
  private readonly tracks: TrackNetwork;
  private readonly train: TrainSystem;
  private waterMesh!: THREE.Mesh;

  private readonly grassLightMat = new THREE.MeshStandardMaterial({ color: 0x8ab86d, roughness: 0.88 });
  private readonly grassDarkMat = new THREE.MeshStandardMaterial({ color: 0x7fae63, roughness: 0.88 });
  private readonly hillMat = new THREE.MeshStandardMaterial({ color: 0x95c275, roughness: 0.88 });
  private readonly mountainMat = new THREE.MeshStandardMaterial({ color: 0x85a873, roughness: 0.9 });
  private readonly highlandMat = new THREE.MeshStandardMaterial({ color: 0x7e8a7e, roughness: 0.92 });
  private readonly alpineMat = new THREE.MeshStandardMaterial({ color: 0x74767a, roughness: 0.92 });
  private readonly peakMat = new THREE.MeshStandardMaterial({ color: 0x696c72, roughness: 0.92 });
  private readonly snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.72 });
  private readonly riverbedMat = new THREE.MeshStandardMaterial({ color: 0x9b8a72, roughness: 0.94 });

  // Shared prop materials to minimize shader/material allocations
  private readonly treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x73503c, roughness: 0.9 });
  private readonly treeCherryMat = new THREE.MeshStandardMaterial({ color: 0xf2a7b8, roughness: 0.82 });
  private readonly treePineMat = new THREE.MeshStandardMaterial({ color: 0x4f8a5b, roughness: 0.82 });
  private readonly lanternPostMat = new THREE.MeshStandardMaterial({ color: 0x5c4232, roughness: 0.9 });
  private readonly lanternCapMat = new THREE.MeshStandardMaterial({ color: 0x4b382d, roughness: 0.9 });

  private readonly undoStack: WorldSnapshot[] = [];
  private readonly redoStack: WorldSnapshot[] = [];
  private pendingBatchSnapshot: WorldSnapshot | null = null;
  private placementRotStep = 0;
  private readonly elevatedBridgeRamps = new Map<string, [number, number]>();
  public onStationStop?: () => void;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);

    this.tracks = new TrackNetwork(this.root, (gx, gz, level) => {
      const t = this.tiles[gx]?.[gz];
      return t !== undefined && levelForKind(t.kind) <= level && t.rampDir === null;
    });
    this.train = new TrainSystem(this.root);

    this.buildTabletopBase();
    this.buildTerrain();
    this.buildStarterTracks();
    this.buildStarterProps();

    const hoverGeo = new THREE.RingGeometry(0.36, 0.46, 4);
    hoverGeo.rotateX(-Math.PI / 2);
    hoverGeo.rotateY(Math.PI / 4);
    const hoverMat = new THREE.MeshBasicMaterial({
      color: 0xfff4d6,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    this.hoverIndicator = new THREE.Mesh(hoverGeo, hoverMat);
    this.hoverIndicator.visible = false;
    this.root.add(this.hoverIndicator);

    const previewMat = new THREE.MeshStandardMaterial({
      color: 0xfff0c2,
      transparent: true,
      opacity: 0.52,
      roughness: 0.7,
      depthWrite: false,
    });
    this.rampPreviewMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), previewMat);
    this.rampPreviewMesh.visible = false;
    this.root.add(this.rampPreviewMesh);

    this.tunnelGridHelper = new THREE.GridHelper(GRID_SIZE, GRID_SIZE, 0xfff4d6, 0xfff4d6);
    this.tunnelGridHelper.position.y = 0.365;
    const gridMats = Array.isArray(this.tunnelGridHelper.material)
      ? this.tunnelGridHelper.material
      : [this.tunnelGridHelper.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.28;
      m.depthWrite = false;
    }
    this.tunnelGridHelper.visible = false;
    this.root.add(this.tunnelGridHelper);

    this.structurePreviewGroup.visible = false;
    this.root.add(this.structurePreviewGroup);
  }

  public setTunnelXRay(enabled: boolean, level?: number): void {
    this.tunnelXRayEnabled = enabled;
    if (level !== undefined) {
      this.xrayLevel = THREE.MathUtils.clamp(level, 1, 6);
    }
    const levelY = 0.36 + (this.xrayLevel - 1) * LEVEL_STEP;
    this.undergroundPlane.constant = -levelY;
    this.tunnelGridHelper.position.y = levelY + 0.005;
    this.tunnelGridHelper.visible = enabled;

    const fadeEntries: [THREE.MeshStandardMaterial, number][] = [
      [this.hillMat, 2],
      [this.mountainMat, 3],
      [this.highlandMat, 4],
      [this.alpineMat, 5],
      [this.peakMat, 6],
      [this.snowMat, 5],
    ];
    for (const [mat, matLevel] of fadeEntries) {
      const fade = enabled && this.xrayLevel < matLevel;
      mat.transparent = fade;
      mat.opacity = fade ? 0.18 : 1;
      mat.depthWrite = !fade;
      mat.needsUpdate = true;
    }

    // Disable shadow casting/receiving on faded upper terrain & snow caps so X-Ray stays clean
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const tile = this.tiles[x][z];
        const tileLvl = levelForKind(tile.kind);
        const faded = enabled && this.xrayLevel < tileLvl;
        tile.mesh.castShadow =
          !faded && (tileLvl >= 2 || tile.rampDir !== null || tile.cornerRamp !== null);
        tile.mesh.receiveShadow = !faded;
        if (tile.snowCap) {
          tile.snowCap.castShadow = !faded && tile.kind === 'summit';
          tile.snowCap.receiveShadow = !faded;
        }
      }
    }

    this.setHoveredTile(this.lastHoveredTile);
  }

  public isXRayEnabled(): boolean {
    return this.tunnelXRayEnabled;
  }

  public getXRayLevel(): number {
    return this.xrayLevel;
  }

  public getTileFromRay(ray: THREE.Ray): TileData | null {
    const hit = new THREE.Vector3();
    if (!ray.intersectPlane(this.undergroundPlane, hit)) return null;
    const gx = Math.floor(hit.x + HALF);
    const gz = Math.floor(hit.z + HALF);
    return this.tiles[gx]?.[gz] ?? null;
  }

  public getRaycastTargets(): THREE.Object3D[] {
    return this.tileMeshes;
  }

  public getTileFromObject(obj: THREE.Object3D): TileData | null {
    const { gx, gz } = obj.userData as { gx?: number; gz?: number };
    if (gx === undefined || gz === undefined) return null;
    return this.tiles[gx]?.[gz] ?? null;
  }

  public getTileAt(gx: number, gz: number): TileData | null {
    return this.tiles[gx]?.[gz] ?? null;
  }

  public getSurfaceLevel(tile: TileData): number {
    return tile.kind === 'water' ? 1 : levelForKind(tile.kind);
  }

  public hasTrack(gx: number, gz: number): boolean {
    return this.tracks.hasNode(gx, gz);
  }

  public hasSurfaceTrack(tile: TileData): boolean {
    return this.tracks.hasNode(tile.gx, tile.gz, this.getSurfaceLevel(tile));
  }

  public isTunnel(gx: number, gz: number): boolean {
    return this.tracks.isTunnel(gx, gz);
  }

  public isTJunction(gx: number, gz: number, level: number): boolean {
    return this.tracks.isTJunction(gx, gz, level);
  }

  public toggleSwitch(gx: number, gz: number, level: number): boolean {
    const entryDir = this.train.getApproachEntryDir(this.tracks, gx, gz, level);
    return this.tracks.toggleSwitch(gx, gz, level, entryDir);
  }

  public setHoveredTile(tile: TileData | null): void {
    this.lastHoveredTile = tile;
    if (!tile) {
      this.hoverIndicator.visible = false;
      this.rampPreviewMesh.visible = false;
      this.structurePreviewGroup.visible = false;
      this.tracks.setHoveredSwitchTile(null, null, null);
      return;
    }
    const world = this.gridToWorld(tile.gx, tile.gz);
    const xrayY = 0.36 + (this.xrayLevel - 1) * LEVEL_STEP + 0.025;
    const hoverY = this.tunnelXRayEnabled ? xrayY : tile.topY + 0.025;
    this.hoverIndicator.position.set(world.x, hoverY, world.z);
    this.hoverIndicator.visible = true;
    const activeLvl = this.tunnelXRayEnabled ? this.xrayLevel : this.getSurfaceLevel(tile);
    const entryDir = this.tracks.isTJunction(tile.gx, tile.gz, activeLvl)
      ? this.train.getApproachEntryDir(this.tracks, tile.gx, tile.gz, activeLvl)
      : null;
    this.tracks.setHoveredSwitchTile(tile.gx, tile.gz, activeLvl, entryDir);
    this.updateRampPreview(tile);
    this.updateStructurePreview(tile);
  }

  public setStructurePreviewKind(kind: StructureKind | null): void {
    if (this.structurePreviewKind === kind) {
      this.updateStructurePreview(this.lastHoveredTile);
      return;
    }
    this.structurePreviewKind = kind;
    while (this.structurePreviewGroup.children.length > 0) {
      const child = this.structurePreviewGroup.children[0];
      this.structurePreviewGroup.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
    if (kind) {
      const { group } = createStationMesh(kind);
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = (obj.material as THREE.Material).clone();
          mat.transparent = true;
          mat.opacity = 0.55;
          mat.depthWrite = false;
          obj.material = mat;
          obj.castShadow = false;
        }
      });
      this.structurePreviewGroup.add(group);
    }
    this.updateStructurePreview(this.lastHoveredTile);
  }

  public rotateStructure(delta: number): void {
    this.placementRotStep = (((this.placementRotStep + delta) % 4) + 4) % 4;
    this.updateStructurePreview(this.lastHoveredTile);
  }

  public getStructureDirectionLabel(): string {
    const labels = ['Sul', 'Leste', 'Norte', 'Oeste'];
    return labels[this.placementRotStep];
  }

  private updateStructurePreview(tile: TileData | null): void {
    if (
      !this.structurePreviewKind ||
      !tile ||
      tile.kind === 'water' ||
      tile.prop ||
      this.tracks.hasNode(tile.gx, tile.gz, this.getSurfaceLevel(tile))
    ) {
      this.structurePreviewGroup.visible = false;
      return;
    }
    const world = this.gridToWorld(tile.gx, tile.gz);
    this.structurePreviewGroup.position.set(world.x, tile.topY, world.z);
    this.structurePreviewGroup.rotation.y = this.placementRotStep * (Math.PI / 2);
    this.structurePreviewGroup.visible = true;
  }

  public setRampPreviewEnabled(enabled: boolean): void {
    this.rampPreviewEnabled = enabled;
    this.updateRampPreview(this.lastHoveredTile);
  }

  public rotateRamp(delta: number): void {
    this.rampRotStep = (((this.rampRotStep + delta) % 4) + 4) % 4;
    this.updateRampPreview(this.lastHoveredTile);
  }

  public getRampDirectionLabel(): string {
    const labels = ['Norte', 'Leste', 'Sul', 'Oeste'];
    return labels[this.rampRotStep];
  }

  public getCurrentRampDir(): [number, number] {
    const dirs: [number, number][] = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    return dirs[this.rampRotStep];
  }

  private findCornerRampMatch(
    tile: TileData,
  ): { dir: [number, number]; highY: number } | null {
    const lvl = levelForKind(tile.kind);
    if (lvl < 1 || lvl >= 6 || tile.prop || this.tracks.hasNode(tile.gx, tile.gz, lvl)) {
      return null;
    }
    const corners: [number, number][] = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [sx, sz] of corners) {
      const nbX = this.tiles[tile.gx + sx]?.[tile.gz];
      const nbZ = this.tiles[tile.gx]?.[tile.gz + sz];
      if (!nbX || !nbZ) continue;
      if (levelForKind(nbX.kind) !== lvl || levelForKind(nbZ.kind) !== lvl) continue;
      const matchX = nbX.rampDir !== null && nbX.rampDir[0] === 0 && nbX.rampDir[1] === sz;
      const matchZ = nbZ.rampDir !== null && nbZ.rampDir[0] === sx && nbZ.rampDir[1] === 0;
      if (matchX && matchZ) {
        return { dir: [sx, sz], highY: Math.max(nbX.rampHighY, nbZ.rampHighY) };
      }
    }
    return null;
  }

  private updateRampPreview(tile: TileData | null): void {
    const surfaceLvl = tile ? this.getSurfaceLevel(tile) : 0;
    if (
      !this.rampPreviewEnabled ||
      !tile ||
      surfaceLvl < 1 ||
      surfaceLvl >= 6 ||
      tile.prop
    ) {
      this.rampPreviewMesh.visible = false;
      return;
    }

    const cornerMatch = this.findCornerRampMatch(tile);
    const world = this.gridToWorld(tile.gx, tile.gz);
    this.rampPreviewMesh.geometry.dispose();
    if (cornerMatch) {
      this.rampPreviewMesh.geometry = this.createCornerRampGeometry(
        TILE_SIZE * 0.985,
        tile.elevation,
        cornerMatch.highY,
        cornerMatch.dir[0],
        cornerMatch.dir[1],
      );
    } else {
      const dir = this.getCurrentRampDir();
      const lowY = tile.kind === 'water' ? 0.395 : tile.elevation;
      const highY = tile.kind === 'water' ? 0.92 : tile.elevation + LEVEL_STEP;
      this.rampPreviewMesh.geometry = this.createRampGeometry(
        TILE_SIZE * 0.985,
        lowY,
        highY,
        dir,
      );
    }
    this.rampPreviewMesh.position.set(world.x, 0.01, world.z);
    this.rampPreviewMesh.visible = true;
  }

  public placeManualRamp(tile: TileData): boolean {
    const surfaceLvl = this.getSurfaceLevel(tile);
    if (surfaceLvl < 1 || surfaceLvl >= 6 || tile.prop) {
      return false;
    }

    const cornerMatch = this.findCornerRampMatch(tile);
    if (cornerMatch) {
      if (tile.manualRamp && tile.cornerRamp !== null) {
        tile.manualRamp = false;
        this.applyTileCornerRamp(tile, null, tile.elevation);
      } else {
        tile.manualRamp = true;
        tile.rampDir = null;
        this.applyTileCornerRamp(tile, cornerMatch.dir, cornerMatch.highY);
      }
      this.syncRampsAndTracks();
      this.updateRampPreview(tile);
      return true;
    }

    const dir = this.getCurrentRampDir();
    const isSameManual =
      tile.manualRamp &&
      tile.rampDir !== null &&
      tile.rampDir[0] === dir[0] &&
      tile.rampDir[1] === dir[1];

    const lowY = tile.kind === 'water' ? 0.395 : tile.elevation;
    const highY = tile.kind === 'water' ? 0.92 : tile.elevation + LEVEL_STEP;

    if (isSameManual) {
      tile.manualRamp = false;
      this.applyTileRamp(tile, null, lowY);
    } else {
      tile.manualRamp = true;
      this.applyTileRamp(tile, dir, highY);
    }
    this.syncRampsAndTracks();
    this.updateRampPreview(tile);
    return true;
  }

  public placeBridgeFlat(tile: TileData, preferredLevel?: number): number | null {
    if (tile.prop) return null;
    const surfLvl = this.getSurfaceLevel(tile);

    let targetLvl: number | null = null;
    if (preferredLevel !== undefined) {
      if (
        preferredLevel >= surfLvl &&
        preferredLevel <= 6 &&
        !this.tracks.hasNode(tile.gx, tile.gz, preferredLevel)
      ) {
        targetLvl = preferredLevel;
      } else {
        return null;
      }
    } else if (
      this.tunnelXRayEnabled &&
      this.xrayLevel >= surfLvl &&
      this.xrayLevel <= 6 &&
      !this.tracks.hasNode(tile.gx, tile.gz, this.xrayLevel)
    ) {
      targetLvl = this.xrayLevel;
    } else {
      // Match an adjacent non-tunnel track/bridge level >= surfLvl
      for (const d of TRACK_DIRS) {
        const nb = this.tiles[tile.gx + d.dx]?.[tile.gz + d.dz];
        if (!nb) continue;
        for (const node of this.tracks.getNodesAt(nb.gx, nb.gz)) {
          if (
            !node.isTunnel &&
            node.level >= surfLvl &&
            node.level <= 6 &&
            !this.tracks.hasNode(tile.gx, tile.gz, node.level)
          ) {
            if (targetLvl === null || node.level < targetLvl) {
              targetLvl = node.level;
            }
          }
        }
      }
      if (targetLvl === null) {
        const startLvl = tile.kind === 'water' ? 1 : surfLvl + 1;
        if (startLvl <= 6 && !this.tracks.hasNode(tile.gx, tile.gz, startLvl)) {
          targetLvl = startLvl;
        }
      }
    }

    if (targetLvl === null) return null;

    if (targetLvl === surfLvl && tile.kind === 'water') {
      tile.manualRamp = false;
      tile.rampDir = null;
      tile.rampHighY = 0.395;
    }
    this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${targetLvl}`);

    const world = this.gridToWorld(tile.gx, tile.gz);
    const levelElev = 0.36 + (targetLvl - 1) * LEVEL_STEP;
    const trackY = targetLvl === 1 && tile.kind === 'water' ? 0.42 : levelElev + 0.025;
    const added = this.tracks.setNodeWorld(
      tile.gx,
      tile.gz,
      targetLvl,
      world.x,
      world.z,
      trackY,
      true,
      false,
      false,
    );
    if (!added) return null;

    this.syncRampsAndTracks();
    return targetLvl;
  }

  public placeBridgeOverpass(tile: TileData, preferredLevel?: number): number | null {
    if (tile.prop) return null;
    const surfLvl = this.getSurfaceLevel(tile);
    const minLvl = surfLvl + 1;
    if (minLvl > 6) return null;

    let targetLvl: number | null = null;
    if (preferredLevel !== undefined) {
      if (
        preferredLevel >= minLvl &&
        preferredLevel <= 6 &&
        !this.tracks.hasNode(tile.gx, tile.gz, preferredLevel)
      ) {
        targetLvl = preferredLevel;
      } else {
        return null;
      }
    } else if (
      this.tunnelXRayEnabled &&
      this.xrayLevel >= minLvl &&
      this.xrayLevel <= 6 &&
      !this.tracks.hasNode(tile.gx, tile.gz, this.xrayLevel)
    ) {
      targetLvl = this.xrayLevel;
    } else {
      for (let cand = minLvl; cand <= 6; cand++) {
        if (!this.tracks.hasNode(tile.gx, tile.gz, cand)) {
          targetLvl = cand;
          break;
        }
      }
    }

    if (targetLvl === null) return null;
    this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${targetLvl}`);

    const world = this.gridToWorld(tile.gx, tile.gz);
    const levelElev = 0.36 + (targetLvl - 1) * LEVEL_STEP;
    const added = this.tracks.setNodeWorld(
      tile.gx,
      tile.gz,
      targetLvl,
      world.x,
      world.z,
      levelElev + 0.025,
      true,
      false,
      false,
    );
    if (!added) return null;

    this.syncRampsAndTracks();
    return targetLvl;
  }

  public placeBridgeRamp(tile: TileData): boolean {
    if (tile.prop) return false;
    const surfLvl = this.getSurfaceLevel(tile);
    if (surfLvl < 1 || surfLvl >= 6) return false;

    const dir = this.getCurrentRampDir();
    let targetLvl =
      this.tunnelXRayEnabled && this.xrayLevel >= surfLvl && this.xrayLevel < 6
        ? this.xrayLevel
        : tile.kind === 'water'
          ? 1
          : this.tracks.hasNode(tile.gx, tile.gz, surfLvl)
            ? surfLvl + 1
            : surfLvl;

    if (targetLvl >= 6) return false;

    const existing = this.tracks.getNodeAt(tile.gx, tile.gz, targetLvl);
    if (existing && (!existing.isWater || existing.isTunnel)) {
      if (targetLvl + 1 >= 6 || this.tracks.hasNode(tile.gx, tile.gz, targetLvl + 1)) {
        return false;
      }
      targetLvl += 1;
    }

    const world = this.gridToWorld(tile.gx, tile.gz);
    const levelElev = 0.36 + (targetLvl - 1) * LEVEL_STEP;
    const trackY =
      targetLvl === 1 && tile.kind === 'water'
        ? (0.395 + 0.92) / 2 + 0.025
        : levelElev + LEVEL_STEP / 2 + 0.025;

    if (!this.tracks.hasNode(tile.gx, tile.gz, targetLvl)) {
      const added = this.tracks.setNodeWorld(
        tile.gx,
        tile.gz,
        targetLvl,
        world.x,
        world.z,
        trackY,
        true,
        false,
        false,
      );
      if (!added) return false;
    }

    if (targetLvl === surfLvl && tile.kind === 'water') {
      tile.manualRamp = true;
      this.applyTileRamp(tile, dir, 0.92);
    } else {
      this.elevatedBridgeRamps.set(`${tile.gx},${tile.gz},${targetLvl}`, [...dir]);
    }

    this.syncRampsAndTracks();
    this.updateRampPreview(tile);
    return true;
  }

  public canPlaceTrack(tile: TileData): boolean {
    if (tile.kind === 'summit') return false;
    const lvl = this.getSurfaceLevel(tile);
    return !tile.prop && !this.tracks.hasNode(tile.gx, tile.gz, lvl);
  }

  public placeTrack(tile: TileData, rebuildNow = true): boolean {
    if (!this.canPlaceTrack(tile)) return false;
    const lvl = this.getSurfaceLevel(tile);
    const world = this.gridToWorld(tile.gx, tile.gz);
    const trackY = tile.kind === 'water' ? 0.42 : tile.topY + 0.025;
    const added = this.tracks.setNodeWorld(
      tile.gx,
      tile.gz,
      lvl,
      world.x,
      world.z,
      trackY,
      tile.kind === 'water',
      false,
      false,
    );
    if (added && rebuildNow) {
      this.syncRampsAndTracks();
    }
    return added;
  }

  public connectTrackRamp(from: TileData, to: TileData): boolean {
    const dx = to.gx - from.gx;
    const dz = to.gz - from.gz;
    if (Math.abs(dx) + Math.abs(dz) !== 1) return false;

    const lvlFrom = this.getSurfaceLevel(from);
    const lvlTo = this.getSurfaceLevel(to);
    if (Math.abs(lvlFrom - lvlTo) !== 1) return false;

    const lower = lvlFrom < lvlTo ? from : to;
    const upper = lvlFrom < lvlTo ? to : from;
    const lowerSurfaceLvl = this.getSurfaceLevel(lower);
    if (lowerSurfaceLvl < 1 || lowerSurfaceLvl >= 6) return false;

    const rampDir: [number, number] = [upper.gx - lower.gx, upper.gz - lower.gz];
    lower.manualRamp = true;
    this.applyTileRamp(lower, rampDir, upper.elevation);

    if (!this.hasSurfaceTrack(lower)) {
      this.placeTrack(lower, false);
    }
    if (!this.hasSurfaceTrack(upper)) {
      this.placeTrack(upper, false);
    }
    this.syncRampsAndTracks();
    return true;
  }

  private resolveTunnelLevel(tile: TileData): number | null {
    const tileLvl = levelForKind(tile.kind);
    if (tileLvl < 2) return null; // Must be hill (2) or mountain (3)

    if (this.tunnelXRayEnabled && this.xrayLevel < tileLvl) {
      return this.xrayLevel;
    }

    for (const d of TRACK_DIRS) {
      const nb = this.tiles[tile.gx + d.dx]?.[tile.gz + d.dz];
      if (!nb) continue;
      for (const candLvl of [1, 2, 3, 4, 5]) {
        if (candLvl < tileLvl && this.tracks.hasNode(nb.gx, nb.gz, candLvl)) {
          return candLvl;
        }
      }
    }
    return 1;
  }

  public canPlaceTunnel(tile: TileData, level: number): boolean {
    const tileLvl = levelForKind(tile.kind);
    return tileLvl > level && !this.tracks.hasNode(tile.gx, tile.gz, level);
  }

  public placeTunnel(tile: TileData, rebuildNow = true): boolean {
    const level = this.resolveTunnelLevel(tile);
    if (level === null || !this.canPlaceTunnel(tile, level)) return false;

    const trackY = 0.36 + (level - 1) * LEVEL_STEP + 0.025;
    const world = this.gridToWorld(tile.gx, tile.gz);
    const added = this.tracks.setNodeWorld(
      tile.gx,
      tile.gz,
      level,
      world.x,
      world.z,
      trackY,
      false,
      false,
      true,
    );
    if (!added) return false;

    // Open connections only toward existing tunnels or surface tracks adjacent at the time of tunnel placement
    let openedCount = 0;
    let firstOpened: (typeof TRACK_DIRS)[number] | null = null;
    for (const d of TRACK_DIRS) {
      const nbTile = this.tiles[tile.gx + d.dx]?.[tile.gz + d.dz];
      if (!nbTile) continue;
      const nbNode = this.tracks.getNodeAt(nbTile.gx, nbTile.gz, level);
      if (nbNode) {
        if (nbNode.isTunnel) {
          this.tracks.openTunnelDir(tile.gx, tile.gz, level, d.key);
          this.tracks.openTunnelDir(nbTile.gx, nbTile.gz, level, d.opposite);
          openedCount++;
          if (!firstOpened) firstOpened = d;
        } else if (nbTile.rampDir === null) {
          this.tracks.openTunnelDir(tile.gx, tile.gz, level, d.key);
          openedCount++;
          if (!firstOpened) firstOpened = d;
        }
      }
    }

    // If tunnel extends from 1 direction toward a lower-terrain exit, open the exit portal too
    if (openedCount === 1 && firstOpened) {
      const opp = TRACK_DIRS.find((d) => d.key === firstOpened!.opposite)!;
      const oppTile = this.tiles[tile.gx + opp.dx]?.[tile.gz + opp.dz];
      if (oppTile && levelForKind(oppTile.kind) <= level && oppTile.rampDir === null) {
        this.tracks.openTunnelDir(tile.gx, tile.gz, level, opp.key);
      }
    } else if (openedCount === 0) {
      // Standalone click on a hill edge: open portals toward adjacent lower-level terrain
      for (const d of TRACK_DIRS) {
        const nbTile = this.tiles[tile.gx + d.dx]?.[tile.gz + d.dz];
        if (nbTile && levelForKind(nbTile.kind) <= level && nbTile.rampDir === null) {
          this.tracks.openTunnelDir(tile.gx, tile.gz, level, d.key);
        }
      }
    }

    if (rebuildNow) {
      this.syncRampsAndTracks();
    }
    return true;
  }

  public openTunnelBetween(from: TileData, to: TileData): boolean {
    const dx = to.gx - from.gx;
    const dz = to.gz - from.gz;
    const d = TRACK_DIRS.find((item) => item.dx === dx && item.dz === dz);
    if (!d) return false;

    for (const lvl of [1, 2, 3, 4, 5]) {
      const toNode = this.tracks.getNodeAt(to.gx, to.gz, lvl);
      if (toNode && toNode.isTunnel && levelForKind(from.kind) <= lvl && from.rampDir === null) {
        this.tracks.openTunnelDir(to.gx, to.gz, lvl, d.opposite);
        this.syncRampsAndTracks();
        return true;
      }
    }
    return false;
  }

  public placeProp(
    tile: TileData,
    type: PropType,
    animate = true,
    explicitRotY?: number,
  ): boolean {
    const surfLvl = this.getSurfaceLevel(tile);
    if (
      tile.kind === 'water' ||
      tile.kind === 'summit' ||
      tile.prop ||
      this.tracks.hasNode(tile.gx, tile.gz, surfLvl)
    ) {
      return false;
    }
    const world = this.gridToWorld(tile.gx, tile.gz);
    const phase = (tile.gx * 1.7 + tile.gz * 2.3) % (Math.PI * 2);
    const initialScale = animate ? 0.01 : 1;
    const initialAge = animate ? 0 : 0.35;

    if (type === 'tree') {
      const isCherry = (tile.gx + tile.gz) % 3 === 0;
      const mesh = this.createTreeMesh(isCherry);
      mesh.position.set(world.x, tile.topY, world.z);
      mesh.scale.setScalar(initialScale);
      this.root.add(mesh);
      tile.prop = { type, mesh, spawnAge: initialAge, phase };
    } else if (type === 'lantern') {
      const { group, light, glowMat } = this.createLanternMesh();
      group.position.set(world.x, tile.topY, world.z);
      group.scale.setScalar(initialScale);
      this.root.add(group);
      tile.prop = { type, mesh: group, spawnAge: initialAge, phase, light, glowMat };
    } else {
      const { group, windowMat, passengers, smokePuffs } = createStationMesh(type);
      group.position.set(world.x, tile.topY, world.z);
      group.rotation.y =
        explicitRotY !== undefined ? explicitRotY : this.placementRotStep * (Math.PI / 2);
      group.scale.setScalar(initialScale);
      this.root.add(group);
      tile.prop = {
        type,
        mesh: group,
        spawnAge: initialAge,
        phase,
        windowMat,
        passengers,
        smokePuffs,
      };
    }
    return true;
  }

  public removeProp(tile: TileData): boolean {
    if (this.tunnelXRayEnabled) {
      // In X-Ray mode, only remove on the selected X-Ray level
      if (this.tracks.removeNode(tile.gx, tile.gz, this.xrayLevel, false)) {
        this.syncRampsAndTracks();
        return true;
      }
      if (tile.prop && this.getSurfaceLevel(tile) === this.xrayLevel) {
        tile.prop.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        });
        this.root.remove(tile.prop.mesh);
        tile.prop = undefined;
        return true;
      }
      return false;
    }

    // Surface mode: remove prop on top, or surface track (never touch underground tunnels)
    if (tile.prop) {
      tile.prop.mesh.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      this.root.remove(tile.prop.mesh);
      tile.prop = undefined;
      return true;
    }

    const surfLvl = this.getSurfaceLevel(tile);
    // Remove elevated bridges above surface first, then surface track
    const elevatedBridges = this.tracks
      .getNodesAt(tile.gx, tile.gz)
      .filter((n) => n.isWater && !n.isTunnel && n.level > surfLvl)
      .sort((a, b) => b.level - a.level);
    if (elevatedBridges.length > 0) {
      const topLvl = elevatedBridges[0].level;
      if (this.tracks.removeNode(tile.gx, tile.gz, topLvl, false)) {
        this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${topLvl}`);
        this.syncRampsAndTracks();
        return true;
      }
    }

    if (this.tracks.removeNode(tile.gx, tile.gz, surfLvl, false)) {
      this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${surfLvl}`);
      this.syncRampsAndTracks();
      return true;
    }

    return false;
  }

  public toggleTrainPause(): boolean {
    const next = !this.train.isPaused();
    this.train.setPaused(next);
    return next;
  }

  public rotatePlacement(): number {
    this.placementRotStep = (this.placementRotStep + 1) % 4;
    return this.placementRotStep;
  }

  public hasAdjacentStation(gx: number, gz: number, level: number): boolean {
    for (const d of TRACK_DIRS) {
      const nb = this.tiles[gx + d.dx]?.[gz + d.dz];
      if (!nb || this.getSurfaceLevel(nb) !== level) continue;
      const prop = nb.prop;
      if (
        !prop ||
        (prop.type !== 'tea_house' && prop.type !== 'bakery' && prop.type !== 'observatory')
      ) {
        continue;
      }
      // Only stop when the train is in front of the station's platform (+Z local axis)
      const yaw = prop.mesh.rotation.y;
      const frontDx = Math.round(Math.sin(yaw));
      const frontDz = Math.round(Math.cos(yaw));
      if (nb.gx + frontDx === gx && nb.gz + frontDz === gz) {
        return true;
      }
    }
    return false;
  }

  public beginEditBatch(): void {
    if (!this.pendingBatchSnapshot) {
      this.pendingBatchSnapshot = this.captureSnapshot();
    }
  }

  public commitEditBatch(changed: boolean): void {
    if (changed && this.pendingBatchSnapshot) {
      this.undoStack.push(this.pendingBatchSnapshot);
      if (this.undoStack.length > 40) this.undoStack.shift();
      this.redoStack.length = 0;
    }
    this.pendingBatchSnapshot = null;
  }

  public undo(): boolean {
    const snap = this.undoStack.pop();
    if (!snap) return false;
    this.redoStack.push(this.captureSnapshot());
    this.restoreSnapshot(snap);
    return true;
  }

  public redo(): boolean {
    const snap = this.redoStack.pop();
    if (!snap) return false;
    this.undoStack.push(this.captureSnapshot());
    this.restoreSnapshot(snap);
    return true;
  }

  public getSnapshot(): WorldSnapshot {
    return this.captureSnapshot();
  }

  public loadSnapshot(snap: WorldSnapshot): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.restoreSnapshot(snap);
  }

  public getWorldStats(isTwilight: boolean): WorldStats {
    let tracks = 0;
    let bridges = 0;
    for (const node of this.tracks.getAllNodes()) {
      tracks++;
      if (node.isWater) bridges++;
    }

    let trees = 0;
    let lanterns = 0;
    let cottages = 0;
    const stations = { tea_house: false, bakery: false, observatory: false };

    for (let x = 0; x < GRID_SIZE; x++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const p = this.tiles[x][z].prop;
        if (!p) continue;
        if (p.type === 'tree') trees++;
        else if (p.type === 'lantern') lanterns++;
        else if (p.type === 'cottage') cottages++;
        else if (p.type === 'tea_house') stations.tea_house = true;
        else if (p.type === 'bakery') stations.bakery = true;
        else if (p.type === 'observatory') stations.observatory = true;
      }
    }

    return { tracks, bridges, trees, lanterns, cottages, stations, isTwilight };
  }

  public sculptTerrain(tile: TileData, delta: 1 | -1): boolean {
    if (tile.prop) return false;

    if (tile.kind === 'summit' && delta === 1) {
      tile.summitVariant = ((tile.summitVariant ?? 0) + 1) % 4;
      this.syncSnowCapAndNeighbors(tile);
      return true;
    }

    const order: TileKind[] = [
      'water',
      'grass',
      'hill',
      'mountain',
      'highland',
      'alpine',
      'peak',
      'summit',
    ];
    const idx = order.indexOf(tile.kind);
    const nextIdx = THREE.MathUtils.clamp(idx + delta, 0, order.length - 1);
    if (nextIdx === idx) return false;

    const nextKind = order[nextIdx];
    const nextLvl = levelForKind(nextKind);

    // Keep any underground tunnels strictly below the new surface level
    for (const node of this.tracks.getNodesAt(tile.gx, tile.gz)) {
      if (node.isTunnel && nextLvl <= node.level) {
        return false;
      }
    }

    const oldSurfaceLvl = this.getSurfaceLevel(tile);
    const nextSurfaceLvl = nextKind === 'water' ? 1 : nextLvl;
    const surfaceNode = this.tracks.getNodeAt(tile.gx, tile.gz, oldSurfaceLvl);

    if (surfaceNode && !surfaceNode.isTunnel) {
      if (nextKind === 'summit') return false;
      if (oldSurfaceLvl === nextSurfaceLvl) {
        // grass <-> water keeps surface level 1 and toggles bridge mode
        surfaceNode.isWater = nextKind === 'water';
      } else {
        if (this.tracks.hasNode(tile.gx, tile.gz, nextSurfaceLvl)) {
          return false;
        }
        this.tracks.moveNodeLevel(
          tile.gx,
          tile.gz,
          oldSurfaceLvl,
          nextSurfaceLvl,
          nextKind === 'water',
        );
        this.train.relocateNodeLevel(tile.gx, tile.gz, oldSurfaceLvl, nextSurfaceLvl);
      }
    }

    const wasSummit = tile.kind === 'summit';
    if (nextKind === 'summit') {
      tile.summitVariant = 0;
    } else {
      tile.summitVariant = undefined;
    }
    this.applyTileKind(tile, nextKind);
    if (wasSummit || nextKind === 'summit') {
      this.syncSnowCapAndNeighbors(tile);
    }
    this.syncRampsAndTracks();
    return true;
  }

  public update(dt: number, elapsed: number, lanternStrength: number): void {
    this.waterMesh.position.y = 0.24 + Math.sin(elapsed * 1.4) * 0.015;
    this.train.update(
      dt,
      this.tracks,
      (gx, gz, lvl) => this.hasAdjacentStation(gx, gz, lvl),
      this.onStationStop,
    );

    for (let x = 0; x < GRID_SIZE; x++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const prop = this.tiles[x][z].prop;
        if (!prop) continue;

        if (prop.spawnAge < 0.35) {
          prop.spawnAge = Math.min(0.35, prop.spawnAge + dt);
          const t = prop.spawnAge / 0.35;
          const s = this.easeOutBack(t);
          prop.mesh.scale.set(s, s, s);
        }

        if (prop.type === 'tree') {
          prop.mesh.rotation.z = Math.sin(elapsed * 1.5 + prop.phase) * 0.035;
          prop.mesh.rotation.x = Math.cos(elapsed * 1.2 + prop.phase) * 0.02;
        }

        if (prop.type === 'lantern' && prop.light && prop.glowMat) {
          prop.light.visible = lanternStrength > 0.22;
          if (prop.light.visible) {
            const flicker = 0.92 + Math.sin(elapsed * 5.2 + prop.phase) * 0.08;
            prop.light.intensity = lanternStrength * 1.8 * flicker;
            prop.glowMat.emissiveIntensity = (0.4 + lanternStrength * 1.1) * flicker;
          } else {
            prop.glowMat.emissiveIntensity = 0.35;
          }
        }

        if (prop.windowMat) {
          prop.windowMat.emissiveIntensity = 0.25 + lanternStrength * 0.85;
        }
        if (prop.passengers) {
          prop.passengers.forEach((p, idx) => {
            p.position.y = 0.08 + Math.abs(Math.sin(elapsed * 3.2 + prop.phase + idx)) * 0.02;
          });
        }
        if (prop.smokePuffs) {
          const baseX = prop.type === 'bakery' ? -0.32 : prop.type === 'tea_house' ? 0.16 : 0.17;
          const baseY = prop.type === 'bakery' ? 0.62 : prop.type === 'tea_house' ? 0.77 : 0.76;
          const baseZ = prop.type === 'bakery' ? -0.06 : prop.type === 'tea_house' ? -0.18 : -0.09;
          for (let i = 0; i < prop.smokePuffs.length; i++) {
            const puff = prop.smokePuffs[i];
            const t = (elapsed * 0.34 + prop.phase * 0.15 + i / prop.smokePuffs.length) % 1;
            puff.position.set(
              baseX + t * 0.06,
              baseY + t * 0.22,
              baseZ - t * 0.04,
            );
            puff.rotation.y = elapsed * 0.5 + i;
            const s = t < 0.45 ? 0.45 + (t / 0.45) * 0.7 : 1.15 * (1 - (t - 0.45) / 0.55);
            puff.scale.setScalar(Math.max(0.05, s));
          }
        }
      }
    }
  }

  private gridToWorld(gx: number, gz: number): { x: number; z: number } {
    return {
      x: gx * TILE_SIZE - HALF + TILE_SIZE / 2,
      z: gz * TILE_SIZE - HALF + TILE_SIZE / 2,
    };
  }

  private buildTabletopBase(): void {
    const baseGeo = new THREE.BoxGeometry(GRID_SIZE + 0.4, 1.1, GRID_SIZE + 0.4);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x7a5743,
      roughness: 0.92,
      metalness: 0.02,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.55;
    base.receiveShadow = true;
    this.root.add(base);

    const rimGeo = new THREE.BoxGeometry(GRID_SIZE + 0.56, 0.24, GRID_SIZE + 0.56);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x5d4132,
      roughness: 0.95,
    });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.y = -1.05;
    this.root.add(rim);
  }

  private buildTerrain(): void {
    for (let x = 0; x < GRID_SIZE; x++) {
      this.tiles[x] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        const streamCenter = 7.5 + Math.sin(x * 0.45) * 2.1;
        const isWater = Math.abs(z - streamCenter) < 1.05;

        const distHill1 = Math.hypot(x - 2.5, z - 2.5);
        const distHill2 = Math.hypot(x - 13, z - 12.5);
        const isHill = !isWater && (distHill1 < 3.2 || distHill2 < 2.9);

        const kind: TileKind = isWater ? 'water' : isHill ? 'hill' : 'grass';
        const elevation = elevationForKind(kind);

        const geo = new THREE.BoxGeometry(TILE_SIZE * 0.985, elevation, TILE_SIZE * 0.985);
        const mat = this.materialForKind(kind, x, z);

        const mesh = new THREE.Mesh(geo, mat);
        const world = this.gridToWorld(x, z);
        mesh.position.set(world.x, elevation / 2, world.z);
        mesh.receiveShadow = true;
        mesh.castShadow = kind === 'hill';
        mesh.userData = { gx: x, gz: z };

        this.root.add(mesh);
        this.tileMeshes.push(mesh);

        this.tiles[x][z] = {
          gx: x,
          gz: z,
          kind,
          elevation,
          topY: elevation,
          mesh,
          rampDir: null,
          cornerRamp: null,
          rampHighY: elevation,
          manualRamp: false,
        };
      }
    }

    const waterGeo = new THREE.BoxGeometry(GRID_SIZE - 0.05, 0.18, GRID_SIZE - 0.05);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x67b6c9,
      roughness: 0.18,
      metalness: 0.08,
      transparent: true,
      opacity: 0.76,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = 0.24;
    this.waterMesh.receiveShadow = true;
    this.root.add(this.waterMesh);
  }

  private materialForKind(kind: TileKind, gx: number, gz: number): THREE.MeshStandardMaterial {
    if (kind === 'water') return this.riverbedMat;
    if (kind === 'hill') return this.hillMat;
    if (kind === 'mountain') return this.mountainMat;
    if (kind === 'highland') return this.highlandMat;
    if (kind === 'alpine') return this.alpineMat;
    if (kind === 'peak' || kind === 'summit') return this.peakMat;
    return (gx + gz) % 2 === 0 ? this.grassLightMat : this.grassDarkMat;
  }

  private buildStarterTracks(): void {
    const loopCoords: [number, number][] = [
      [6, 4],
      [7, 4],
      [8, 4],
      [9, 4],
      [10, 4],
      [10, 5],
      [10, 6],
      [10, 7],
      [10, 8],
      [10, 9],
      [10, 10],
      [10, 11],
      [9, 11],
      [8, 11],
      [7, 11],
      [6, 11],
      [6, 10],
      [6, 9],
      [6, 8],
      [6, 7],
      [6, 6],
      [6, 5],
    ];
    for (const [gx, gz] of loopCoords) {
      const tile = this.tiles[gx]?.[gz];
      if (tile) {
        this.placeTrack(tile, false);
      }
    }
    const startWorld = this.gridToWorld(6, 4);
    this.train.setInitialPosition(startWorld.x, 0.385, startWorld.z);
    this.syncRampsAndTracks();
  }

  private syncRampsAndTracks(): void {
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const tile = this.tiles[x][z];
        const lvl = levelForKind(tile.kind);
        // Never auto-ramp water/bridge tiles; bridge ramps are placed explicitly via bridge_ramp
        if (tile.manualRamp || lvl < 1 || lvl >= 6) continue;

        let desiredRamp: [number, number] | null = null;
        let desiredHighY = tile.elevation;

        if (this.tracks.hasNode(x, z, lvl) && !this.tracks.isTunnel(x, z, lvl)) {
          for (const d of TRACK_DIRS) {
            const nb = this.tiles[x + d.dx]?.[z + d.dz];
            if (!nb) continue;
            const nbLvl = levelForKind(nb.kind);
            if (
              nbLvl === lvl + 1 &&
              this.tracks.hasNode(nb.gx, nb.gz, nbLvl) &&
              !this.tracks.hasNode(x, z, nbLvl) &&
              !this.tracks.hasNode(nb.gx, nb.gz, lvl) &&
              !this.tracks.isTunnel(nb.gx, nb.gz, nbLvl) &&
              !this.tracks.isTunnel(nb.gx, nb.gz, lvl)
            ) {
              // Only auto-ramp if this lower tile has no perpendicular same-level track connections
              const hasPerp = TRACK_DIRS.some((sd) => {
                if (Math.abs(sd.dx) === Math.abs(d.dx) && Math.abs(sd.dz) === Math.abs(d.dz)) {
                  return false;
                }
                return this.tracks.hasNode(x + sd.dx, z + sd.dz, lvl);
              });
              if (!hasPerp) {
                desiredRamp = [d.dx, d.dz];
                desiredHighY = nb.elevation;
                break;
              }
            }
          }
        }

        const sameRamp =
          ((tile.rampDir === null && desiredRamp === null) ||
            (tile.rampDir !== null &&
              desiredRamp !== null &&
              tile.rampDir[0] === desiredRamp[0] &&
              tile.rampDir[1] === desiredRamp[1])) &&
          Math.abs(tile.rampHighY - desiredHighY) < 0.001;

        if (!sameRamp) {
          this.applyTileRamp(tile, desiredRamp, desiredHighY);
        }
      }
    }

    // Second pass: only adapt corner tiles where the user explicitly placed a manual ramp
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const tile = this.tiles[x][z];
        if (!tile.manualRamp || tile.rampDir !== null) {
          if (tile.cornerRamp !== null) {
            this.applyTileCornerRamp(tile, null, tile.elevation);
          }
          continue;
        }

        const cornerMatch = this.findCornerRampMatch(tile);
        const desiredCorner = cornerMatch ? cornerMatch.dir : null;
        const desiredHighY = cornerMatch ? cornerMatch.highY : tile.elevation;

        const sameCorner =
          ((tile.cornerRamp === null && desiredCorner === null) ||
            (tile.cornerRamp !== null &&
              desiredCorner !== null &&
              tile.cornerRamp[0] === desiredCorner[0] &&
              tile.cornerRamp[1] === desiredCorner[1])) &&
          Math.abs(tile.rampHighY - desiredHighY) < 0.001;

        if (!sameCorner) {
          this.applyTileCornerRamp(tile, desiredCorner, desiredHighY);
        }
      }
    }

    for (const node of this.tracks.getAllNodes()) {
      const tile = this.tiles[node.gx]?.[node.gz];
      if (!tile) continue;
      if (node.isTunnel) {
        const baseElev = 0.36 + (node.level - 1) * LEVEL_STEP;
        this.tracks.updateNodeSurface(node.gx, node.gz, node.level, baseElev + 0.025, null, 0);
      } else {
        const surfLvl = this.getSurfaceLevel(tile);
        const isSurfaceNode = node.level === surfLvl;
        const elevRampDir = this.elevatedBridgeRamps.get(`${node.gx},${node.gz},${node.level}`) ?? null;
        const rampDir = elevRampDir ?? (isSurfaceNode ? tile.rampDir : null);
        const levelElev = 0.36 + (node.level - 1) * LEVEL_STEP;
        const trackY = elevRampDir
          ? levelElev + LEVEL_STEP / 2 + 0.025
          : node.isWater && !rampDir
            ? node.level === 1 && tile.kind === 'water'
              ? 0.42
              : levelElev + 0.025
            : isSurfaceNode
              ? tile.topY + 0.025
              : levelElev + 0.025;
        const rampSpan = rampDir
          ? elevRampDir
            ? LEVEL_STEP
            : tile.kind === 'water'
              ? tile.rampHighY - 0.395
              : LEVEL_STEP
          : 0;
        this.tracks.updateNodeSurface(
          node.gx,
          node.gz,
          node.level,
          trackY,
          rampDir,
          rampSpan,
        );
      }
    }

    this.tracks.rebuild();
  }

  private applyTileRamp(
    tile: TileData,
    rampDir: [number, number] | null,
    highY: number,
  ): void {
    tile.rampDir = rampDir;
    tile.cornerRamp = null;
    tile.rampHighY = highY;

    // Water tiles stay flat as river surface; bridge deck geometry handles the ramp visual
    if (tile.kind === 'water') {
      tile.topY = rampDir ? (0.395 + highY) / 2 : 0.395;
      return;
    }

    tile.mesh.geometry.dispose();
    if (tile.snowCap) {
      this.root.remove(tile.snowCap);
      tile.snowCap.geometry.dispose();
      tile.snowCap = undefined;
    }

    const size = TILE_SIZE * 0.985;
    if (!rampDir) {
      tile.mesh.geometry = new THREE.BoxGeometry(size, tile.elevation, size);
      tile.mesh.position.y = tile.elevation / 2;
      tile.mesh.castShadow = levelForKind(tile.kind) >= 2;
      tile.topY = tile.elevation;
      this.syncSnowCap(tile);
      return;
    }

    const [dx, dz] = rampDir;
    tile.mesh.geometry = this.createRampGeometry(size, tile.elevation, highY, [dx, dz]);
    tile.mesh.position.y = 0;
    tile.mesh.castShadow = true;
    tile.topY = (tile.elevation + highY) / 2;
    this.syncSnowCap(tile);
  }

  private applyTileCornerRamp(
    tile: TileData,
    cornerDir: [number, number] | null,
    highY: number,
  ): void {
    tile.cornerRamp = cornerDir;
    tile.rampHighY = highY;
    if (tile.kind === 'water') return;

    tile.mesh.geometry.dispose();
    if (tile.snowCap) {
      this.root.remove(tile.snowCap);
      tile.snowCap.geometry.dispose();
      tile.snowCap = undefined;
    }

    const size = TILE_SIZE * 0.985;
    if (!cornerDir) {
      tile.mesh.geometry = new THREE.BoxGeometry(size, tile.elevation, size);
      tile.mesh.position.y = tile.elevation / 2;
      tile.mesh.castShadow = levelForKind(tile.kind) >= 2;
      tile.topY = tile.elevation;
      this.syncSnowCap(tile);
      return;
    }

    tile.mesh.geometry = this.createCornerRampGeometry(
      size,
      tile.elevation,
      highY,
      cornerDir[0],
      cornerDir[1],
    );
    tile.mesh.position.y = 0;
    tile.mesh.castShadow = true;
    tile.topY = (tile.elevation + highY) / 2;
    this.syncSnowCap(tile);
  }

  private createCornerRampGeometry(
    size: number,
    lowY: number,
    highY: number,
    sx: number,
    sz: number,
    slabThickness?: number,
  ): THREE.BoxGeometry {
    const geo = new THREE.BoxGeometry(size, 1, size);
    // Align top-face triangle diagonal with the two low corners when sx * sz < 0
    if (sx * sz < 0) {
      geo.rotateY(Math.PI / 2);
    }
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const isHigh = Math.sign(pos.getX(i)) === sx && Math.sign(pos.getZ(i)) === sz;
      const topY = isHigh ? highY : lowY;
      if (pos.getY(i) < 0) {
        pos.setY(i, slabThickness ? topY - slabThickness : 0);
      } else {
        pos.setY(i, slabThickness ? topY + 0.005 : topY);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  private createRampGeometry(
    size: number,
    lowY: number,
    highY: number,
    rampDir: [number, number],
    slabThickness?: number,
  ): THREE.BoxGeometry {
    const [dx, dz] = rampDir;
    const geo = new THREE.BoxGeometry(size, 1, size);
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const isHigh =
        dx !== 0 ? Math.sign(pos.getX(i)) === dx : Math.sign(pos.getZ(i)) === dz;
      const topY = isHigh ? highY : lowY;
      if (pos.getY(i) < 0) {
        pos.setY(i, slabThickness ? topY - slabThickness : 0);
      } else {
        pos.setY(i, slabThickness ? topY + 0.005 : topY);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  private buildStarterProps(): void {
    const starterTrees: [number, number][] = [
      [2, 2],
      [3, 1],
      [1, 3],
      [5, 4],
      [12, 3],
      [13, 12],
      [11, 13],
      [4, 12],
    ];
    for (const [gx, gz] of starterTrees) {
      const tile = this.tiles[gx]?.[gz];
      if (tile) {
        this.placeProp(tile, 'tree', false);
      }
    }
  }

  private createTreeMesh(isCherry: boolean): THREE.Group {
    const group = new THREE.Group();

    const trunkGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.42, 7);
    const trunk = new THREE.Mesh(trunkGeo, this.treeTrunkMat);
    trunk.position.y = 0.21;
    trunk.castShadow = true;
    group.add(trunk);

    const foliageMat = isCherry ? this.treeCherryMat : this.treePineMat;

    if (isCherry) {
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), foliageMat);
      crown.position.y = 0.62;
      crown.castShadow = true;
      group.add(crown);
    } else {
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 7), foliageMat);
      c1.position.y = 0.55;
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.44, 7), foliageMat);
      c2.position.y = 0.82;
      c2.castShadow = true;
      group.add(c1, c2);
    }

    return group;
  }

  private createLanternMesh(): {
    group: THREE.Group;
    light: THREE.PointLight;
    glowMat: THREE.MeshStandardMaterial;
  } {
    const group = new THREE.Group();

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.055, 0.52, 6),
      this.lanternPostMat,
    );
    post.position.y = 0.26;
    post.castShadow = true;
    group.add(post);

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a1,
      emissive: 0xffb347,
      emissiveIntensity: 0.7,
      roughness: 0.4,
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.18), glowMat);
    bulb.position.y = 0.56;
    group.add(bulb);

    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.1, 4),
      this.lanternCapMat,
    );
    cap.position.y = 0.7;
    cap.rotation.y = Math.PI / 4;
    group.add(cap);

    const light = new THREE.PointLight(0xffb85c, 0.6, 4.2, 1.8);
    light.position.y = 0.58;
    group.add(light);

    return { group, light, glowMat };
  }

  private syncSnowCapAndNeighbors(tile: TileData): void {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const nb = this.tiles[tile.gx + dx]?.[tile.gz + dz];
        if (nb && (nb === tile || nb.kind === 'summit')) {
          this.syncSnowCap(nb);
        }
      }
    }
  }

  private getSummitCenterHeight(tile: TileData): number {
    const heights = [0.62, 0.48, 0.74, 0.86];
    return heights[(tile.summitVariant ?? 0) % 4];
  }

  private buildContinuousSummitGeometry(tile: TileData): THREE.BufferGeometry {
    const size = TILE_SIZE * 0.996;
    const half = size / 2;
    const baseY = tile.elevation + 0.01;
    const collarBottom = tile.elevation - 0.20 + 0.004;
    const isSummit = (gx: number, gz: number): boolean =>
      this.tiles[gx]?.[gz]?.kind === 'summit';

    const centerH = this.getSummitCenterHeight(tile);
    const h: number[][] = [
      [0, 0, 0],
      [0, centerH, 0],
      [0, 0, 0],
    ];

    // Edge midpoints connect smoothly when the orthogonal neighbor is also a summit
    const edgeDirs: [number, number, number, number][] = [
      [-1, 0, 0, 1],
      [1, 0, 2, 1],
      [0, -1, 1, 0],
      [0, 1, 1, 2],
    ];
    for (const [dx, dz, ix, iz] of edgeDirs) {
      const nb = this.tiles[tile.gx + dx]?.[tile.gz + dz];
      if (nb && nb.kind === 'summit') {
        h[ix][iz] = ((centerH + this.getSummitCenterHeight(nb)) * 0.5) * 0.86;
      }
    }

    // Corner vertices rise only when all 4 tiles sharing the corner are summits (avoids outer cliff overhangs)
    const cornerDirs: [number, number, number, number][] = [
      [-1, -1, 0, 0],
      [1, -1, 2, 0],
      [-1, 1, 0, 2],
      [1, 1, 2, 2],
    ];
    for (const [sx, sz, ix, iz] of cornerDirs) {
      const nbX = this.tiles[tile.gx + sx]?.[tile.gz];
      const nbZ = this.tiles[tile.gx]?.[tile.gz + sz];
      const nbD = this.tiles[tile.gx + sx]?.[tile.gz + sz];
      if (
        nbX?.kind === 'summit' &&
        nbZ?.kind === 'summit' &&
        nbD?.kind === 'summit' &&
        isSummit(tile.gx, tile.gz)
      ) {
        const avg =
          (centerH +
            this.getSummitCenterHeight(nbX) +
            this.getSummitCenterHeight(nbZ) +
            this.getSummitCenterHeight(nbD)) /
          4;
        h[ix][iz] = avg * 0.82;
      }
    }

    // Top 3x3 continuous surface (elevated +0.01 above tile top to prevent z-fighting)
    const topPositions: number[] = [];
    for (let ix = 0; ix < 3; ix++) {
      for (let iz = 0; iz < 3; iz++) {
        topPositions.push((ix - 1) * half, baseY + h[ix][iz], (iz - 1) * half);
      }
    }
    const topIndices: number[] = [];
    const idx = (ix: number, iz: number) => ix * 3 + iz;
    for (let ix = 0; ix < 2; ix++) {
      for (let iz = 0; iz < 2; iz++) {
        const a = idx(ix, iz);
        const b = idx(ix, iz + 1);
        const c = idx(ix + 1, iz + 1);
        const d = idx(ix + 1, iz);
        // Split each quadrant along the diagonal that keeps outer corners flat and ridges smooth
        if ((ix + iz) % 2 === 0) {
          topIndices.push(a, b, d, b, c, d);
        } else {
          topIndices.push(a, b, c, a, c, d);
        }
      }
    }
    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPositions, 3));
    topGeo.setIndex(topIndices);
    topGeo.computeVertexNormals();
    const topNonIdx = topGeo.toNonIndexed();
    topGeo.dispose();

    // 4 vertical snow-collar skirts down to collarBottom
    const skirtVerts: number[] = [];
    const pushQuad = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
    ) => {
      skirtVerts.push(
        x0, collarBottom, z0,
        x1, collarBottom, z1,
        x1, y1, z1,
        x0, collarBottom, z0,
        x1, y1, z1,
        x0, y0, z0,
      );
    };

    // +Z edge (left -> right)
    for (let ix = 0; ix < 2; ix++) {
      pushQuad(
        (ix - 1) * half, baseY + h[ix][2], half,
        ix * half, baseY + h[ix + 1][2], half,
      );
    }
    // -Z edge (right -> left)
    for (let ix = 2; ix > 0; ix--) {
      pushQuad(
        (ix - 1) * half, baseY + h[ix][0], -half,
        (ix - 2) * half, baseY + h[ix - 1][0], -half,
      );
    }
    // +X edge (+Z -> -Z)
    for (let iz = 2; iz > 0; iz--) {
      pushQuad(
        half, baseY + h[2][iz], (iz - 1) * half,
        half, baseY + h[2][iz - 1], (iz - 2) * half,
      );
    }
    // -X edge (-Z -> +Z)
    for (let iz = 0; iz < 2; iz++) {
      pushQuad(
        -half, baseY + h[0][iz], (iz - 1) * half,
        -half, baseY + h[0][iz + 1], iz * half,
      );
    }

    const skirtGeo = new THREE.BufferGeometry();
    skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtVerts, 3));
    skirtGeo.computeVertexNormals();

    // Solid snow collar box so all 4 vertical edges are guaranteed visible without culling/z-fighting
    const collarBox = new THREE.BoxGeometry(size, 0.206, size);
    collarBox.deleteAttribute('uv');
    collarBox.translate(0, tile.elevation - 0.093, 0);
    const collarNonIdx = collarBox.toNonIndexed();
    collarBox.dispose();

    const parts: THREE.BufferGeometry[] = [collarNonIdx, topNonIdx, skirtGeo];

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged ?? topNonIdx;
  }

  private syncSnowCap(tile: TileData): void {
    if (tile.snowCap) {
      this.root.remove(tile.snowCap);
      tile.snowCap.geometry.dispose();
      tile.snowCap = undefined;
    }
    if (tile.kind !== 'alpine' && tile.kind !== 'peak' && tile.kind !== 'summit') {
      return;
    }

    const world = this.gridToWorld(tile.gx, tile.gz);
    const size = TILE_SIZE * 0.992;

    if (tile.rampDir !== null) {
      if (tile.kind !== 'alpine') return;
      const snowGeo = this.createRampGeometry(
        size,
        tile.elevation,
        tile.rampHighY,
        tile.rampDir,
        0.13,
      );
      const cap = new THREE.Mesh(snowGeo, this.snowMat);
      cap.position.set(world.x, 0, world.z);
      cap.receiveShadow = true;
      this.root.add(cap);
      tile.snowCap = cap;
      return;
    }

    if (tile.cornerRamp !== null) {
      if (tile.kind !== 'alpine') return;
      const snowGeo = this.createCornerRampGeometry(
        size,
        tile.elevation,
        tile.rampHighY,
        tile.cornerRamp[0],
        tile.cornerRamp[1],
        0.13,
      );
      const cap = new THREE.Mesh(snowGeo, this.snowMat);
      cap.position.set(world.x, 0, world.z);
      cap.receiveShadow = true;
      this.root.add(cap);
      tile.snowCap = cap;
      return;
    }
    if (tile.kind === 'summit') {
      const merged = this.buildContinuousSummitGeometry(tile);
      const cap = new THREE.Mesh(merged, this.snowMat);
      cap.position.set(world.x, 0, world.z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.root.add(cap);
      tile.snowCap = cap;
      return;
    }

    const snowThickness = tile.kind === 'peak' ? 0.2 : 0.13;
    const snowGeo = new THREE.BoxGeometry(size, snowThickness, size);
    const cap = new THREE.Mesh(snowGeo, this.snowMat);
    cap.position.set(world.x, tile.elevation - snowThickness / 2 + 0.004, world.z);
    cap.receiveShadow = true;
    this.root.add(cap);
    tile.snowCap = cap;
  }

  private applyTileKind(tile: TileData, kind: TileKind): void {
    tile.kind = kind;
    tile.rampDir = null;
    tile.cornerRamp = null;
    tile.manualRamp = false;
    tile.elevation = elevationForKind(kind);
    tile.rampHighY = tile.elevation;
    tile.topY = tile.elevation;

    tile.mesh.geometry.dispose();
    tile.mesh.geometry = new THREE.BoxGeometry(
      TILE_SIZE * 0.985,
      tile.elevation,
      TILE_SIZE * 0.985,
    );
    tile.mesh.position.y = tile.elevation / 2;
    tile.mesh.castShadow = levelForKind(kind) >= 2;
    tile.mesh.material = this.materialForKind(kind, tile.gx, tile.gz);
    this.syncSnowCap(tile);
  }

  private captureSnapshot(): WorldSnapshot {
    const terrain: TileKind[][] = [];
    const props: WorldSnapshot['props'] = [];
    const manualRamps: NonNullable<WorldSnapshot['manualRamps']> = [];
    const summitVariants: NonNullable<WorldSnapshot['summitVariants']> = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      terrain[x] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        const tile = this.tiles[x][z];
        terrain[x][z] = tile.kind;
        if (tile.kind === 'summit' && tile.summitVariant) {
          summitVariants.push({ gx: x, gz: z, variant: tile.summitVariant });
        }
        if (tile.manualRamp && tile.rampDir) {
          manualRamps.push({ gx: x, gz: z, dir: [...tile.rampDir] as [number, number] });
        } else if (tile.manualRamp && tile.cornerRamp) {
          manualRamps.push({
            gx: x,
            gz: z,
            dir: [...tile.cornerRamp] as [number, number],
            isCorner: true,
          });
        }
        if (tile.prop) {
          props.push({ gx: x, gz: z, type: tile.prop.type, rotY: tile.prop.mesh.rotation.y });
        }
      }
    }

    const tracks: WorldSnapshot['tracks'] = [];
    for (const node of this.tracks.getAllNodes()) {
      const elevRamp = this.elevatedBridgeRamps.get(`${node.gx},${node.gz},${node.level}`);
      tracks.push({
        gx: node.gx,
        gz: node.gz,
        level: node.level,
        switchBranch: node.switchBranch,
        isTunnel: node.isTunnel || undefined,
        isBridge: node.isWater || undefined,
        rampDir: elevRamp ? ([...elevRamp] as [number, number]) : undefined,
        openDirs: node.tunnelOpenDirs ? Array.from(node.tunnelOpenDirs) : undefined,
      });
    }
    return {
      terrain,
      props,
      tracks,
      manualRamps,
      summitVariants: summitVariants.length > 0 ? summitVariants : undefined,
    };
  }

  private restoreSnapshot(snap: WorldSnapshot): void {
    const variantMap = new Map<string, number>();
    if (snap.summitVariants) {
      for (const v of snap.summitVariants) {
        variantMap.set(`${v.gx},${v.gz}`, v.variant);
      }
    }

    for (let x = 0; x < GRID_SIZE; x++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        const tile = this.tiles[x][z];
        if (tile.prop) {
          tile.prop.mesh.traverse((obj) => {
            if (obj instanceof THREE.Mesh) obj.geometry.dispose();
          });
          this.root.remove(tile.prop.mesh);
          tile.prop = undefined;
        }
        tile.summitVariant = variantMap.get(`${x},${z}`) ?? 0;
        this.applyTileKind(tile, snap.terrain[x][z]);
      }
    }

    // Second pass so adjacent summit tiles connect smoothly once all terrain is restored
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let z = 0; z < GRID_SIZE; z++) {
        if (this.tiles[x][z].kind === 'summit') {
          this.syncSnowCap(this.tiles[x][z]);
        }
      }
    }

    this.elevatedBridgeRamps.clear();
    if (snap.manualRamps) {
      for (const r of snap.manualRamps) {
        const tile = this.tiles[r.gx]?.[r.gz];
        if (tile) {
          tile.manualRamp = true;
          if (r.isCorner) {
            this.applyTileCornerRamp(tile, r.dir, tile.elevation + LEVEL_STEP);
          } else {
            const highY = tile.kind === 'water' ? 0.92 : tile.elevation + LEVEL_STEP;
            this.applyTileRamp(tile, r.dir, highY);
          }
        }
      }
    }

    this.tracks.clearAll();
    for (const t of snap.tracks) {
      const tile = this.tiles[t.gx]?.[t.gz];
      if (!tile) continue;
      const world = this.gridToWorld(tile.gx, tile.gz);
      const isTunnel = Boolean(t.isTunnel);
      const isBridge = t.isBridge ?? (tile.kind === 'water' && !isTunnel);
      const level = t.level ?? (isTunnel ? 1 : this.getSurfaceLevel(tile));
      const levelElev = 0.36 + (level - 1) * LEVEL_STEP;
      const trackY = isTunnel
        ? levelElev + 0.025
        : isBridge
          ? level === 1 && tile.kind === 'water'
            ? 0.42
            : levelElev + 0.025
          : tile.topY + 0.025;
      this.tracks.setNodeWorld(
        tile.gx,
        tile.gz,
        level,
        world.x,
        world.z,
        trackY,
        isBridge,
        false,
        isTunnel,
      );
      if (t.rampDir) {
        this.elevatedBridgeRamps.set(`${tile.gx},${tile.gz},${level}`, [...t.rampDir]);
      }
      this.tracks.setSwitch(tile.gx, tile.gz, level, t.switchBranch);
      if (isTunnel && t.openDirs) {
        for (const dir of t.openDirs) {
          this.tracks.openTunnelDir(tile.gx, tile.gz, level, dir);
        }
      } else if (isTunnel && !t.openDirs) {
        // Backwards-compatible fallback for older saves without openDirs
        for (const d of TRACK_DIRS) {
          this.tracks.openTunnelDir(tile.gx, tile.gz, level, d.key);
        }
      }
    }
    this.syncRampsAndTracks();

    for (const p of snap.props) {
      const tile = this.tiles[p.gx]?.[p.gz];
      if (tile) {
        this.placeProp(tile, p.type, false, p.rotY);
      }
    }
  }

  private easeOutBack(t: number): number {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
}
