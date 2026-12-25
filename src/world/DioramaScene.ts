import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_DIRS, TrackNetwork, type DirKey } from './TrackNetwork';
import { TrainSystem } from './TrainSystem';
import {
  createStationMesh,
  setRoofSnowAmount,
  getRoofSnowAmount,
  setRoofWetAmount,
  getRoofWetAmount,
  type StructureKind,
} from './StationAssets';
import { createSingleBankTreeMesh, createTreeVariantMesh, type TreeVariant } from './TreeAssets';
import { createLampVariantMesh, getLampVariantCount, type LampVariant } from './LampAssets';
import {
  createDetailVariantMesh,
  createFootbridgeMesh,
  createLevelCrossingMesh,
  getDetailVariantCount,
  isFenceVariant,
  type DetailVariant,
} from './DetailAssets';
import {
  createBankCactusMesh,
  createBankDryScrubMesh,
  createBankPalmMesh,
  createDesertFloraMesh,
  getDesertFloraVariantCount,
  type DesertFloraVariant,
} from './DesertFloraAssets';
import {
  createAnimatedPropMesh,
  type AnimatedPropVariant,
  type SpinPart,
} from './AnimatedPropAssets';
import { CarSystem } from './CarSystem';
import { RoadNetwork, type RoadDir, type SerializedRoadNode } from './RoadNetwork';
import { StreamNetwork, STREAM_VARIANT_LABELS } from './StreamNetwork';
import { generateProceduralMap } from './MapGenerator';
import type { WorldStats } from '../systems/CozyScore';

export type TreePropType =
  | 'tree'
  | 'tree_blossom'
  | 'tree_pine'
  | 'tree_oak'
  | 'tree_willow'
  | 'tree_cypress';
export type DesertFloraPropType = DesertFloraVariant;
export type AnimatedPropType = AnimatedPropVariant;
export type LampPropType = 'lantern' | 'lantern_iron' | 'lantern_garden' | 'lantern_harbor';
export type DetailPropType = DetailVariant;
export type PropType =
  | TreePropType
  | DesertFloraPropType
  | AnimatedPropType
  | LampPropType
  | DetailPropType
  | StructureKind;

export function isTreePropType(type: PropType): type is TreePropType {
  return type === 'tree' || type.startsWith('tree_');
}

export function isDesertFloraPropType(type: PropType): type is DesertFloraPropType {
  return type === 'oasis' || type === 'cactus' || type === 'dry_scrub';
}

export function isAnimatedPropType(type: PropType): type is AnimatedPropType {
  return type === 'windmill' || type === 'waterwheel';
}

function isTwoTilePropType(type: PropType): boolean {
  return type === 'train_station' || type === 'sandstone_station' || type === 'oasis';
}

function isTwoTileStationType(type: PropType): boolean {
  return type === 'train_station' || type === 'sandstone_station';
}

export function isLampPropType(type: PropType): type is LampPropType {
  return type === 'lantern' || type.startsWith('lantern_');
}

export function isDetailPropType(type: PropType): type is DetailPropType {
  return (
    type === 'bench_rustic' ||
    type === 'bench_park' ||
    type === 'bush_moss' ||
    type === 'flowers_wild' ||
    type === 'lavender_field' ||
    type === 'planter_box' ||
    type === 'rocks_moss' ||
    type === 'fence_straight' ||
    type === 'fence_corner' ||
    type === 'fence_gate' ||
    type === 'level_crossing' ||
    type === 'footbridge'
  );
}

export function isSubTilePropType(type: PropType): type is LampPropType | DetailPropType {
  return (
    isLampPropType(type) ||
    (isDetailPropType(type) &&
      type !== 'level_crossing' &&
      type !== 'lavender_field' &&
      type !== 'footbridge')
  );
}

function canHostSubTileProps(type: PropType): boolean {
  return type === 'lavender_field' || isSubTilePropType(type);
}

function resolveLampVariant(type: LampPropType): LampVariant {
  if (type === 'lantern_garden') return 'garden';
  if (type === 'lantern_harbor') return 'harbor';
  return 'iron';
}

function resolveTreeVariant(type: TreePropType, gx: number, gz: number): TreeVariant {
  if (type === 'tree_blossom') return 'blossom';
  if (type === 'tree_pine') return 'pine';
  if (type === 'tree_oak') return 'oak';
  if (type === 'tree_willow') return 'willow';
  if (type === 'tree_cypress') return 'cypress';
  return (gx + gz) % 3 === 0 ? 'blossom' : 'pine';
}
export type TileKind =
  | 'water'
  | 'grass'
  | 'hill'
  | 'mountain'
  | 'highland'
  | 'alpine'
  | 'peak'
  | 'summit';

export type MapTheme = 'valley' | 'desert';

export interface WorldSnapshot {
  gridSize?: number;
  seed?: string;
  theme?: MapTheme;
  terrain: TileKind[][];
  props: {
    gx: number;
    gz: number;
    type: PropType;
    rotY: number;
    offsetX?: number;
    offsetZ?: number;
    variant?: number;
  }[];
  tracks: {
    gx: number;
    gz: number;
    level?: number;
    switchBranch: boolean;
    isTunnel?: boolean;
    isBridge?: boolean;
    rampDir?: [number, number];
    openDirs?: DirKey[];
    portalLabel?: string;
  }[];
  manualRamps?: { gx: number; gz: number; dir: [number, number]; isCorner?: boolean }[];
  roads?: SerializedRoadNode[];
  streams?: ([number, number] | [number, number, number])[];
  summitVariants?: { gx: number; gz: number; variant: number }[];
}

interface TileData {
  gx: number;
  gz: number;
  kind: TileKind;
  elevation: number;
  topY: number;
  hasStream?: boolean;
  streamVariant?: number;
  mesh: THREE.Mesh | null;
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
    lightOffset?: THREE.Vector3;
    glowMat?: THREE.MeshStandardMaterial;
    windowMat?: THREE.MeshStandardMaterial;
    passengers?: THREE.Group[];
    smokePuffs?: THREE.Mesh[];
    spinParts?: SpinPart[];
    crossingArms?: THREE.Object3D[];
    crossingLampMat?: THREE.MeshStandardMaterial;
    crossingAngle?: number;
    variant?: number;
    isPartner?: boolean;
    partnerGx?: number;
    partnerGz?: number;
    offsetX?: number;
    offsetZ?: number;
  };
  extraLamps?: NonNullable<TileData['prop']>[];
}

const TILE_SIZE = 1;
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
  private gridSize = 16;
  private half = 8;
  private currentSeed = '';
  private currentTheme: MapTheme = 'valley';
  private baseGroup = new THREE.Group();
  private readonly tiles: TileData[][] = [];
  private readonly activePropTiles = new Set<TileData>();
  private readonly tileMeshes: THREE.Mesh[] = []; // Individual meshes only for sloped ramps/corner ramps
  private readonly unitTileGeo = new THREE.BoxGeometry(TILE_SIZE * 0.985, 1, TILE_SIZE * 0.985);
  private readonly terrainInstancedMeshes: THREE.InstancedMesh[] = [];
  private readonly terrainBucketTiles: TileData[][] = [];
  private readonly terrainInstDummy = new THREE.Object3D();
  private readonly raycastTargets: THREE.Object3D[] = [];
  private terrainInstancesDirty = false;
  private readonly hoverIndicator: THREE.Mesh;
  private readonly rampPreviewMesh: THREE.Mesh;
  private readonly structurePreviewGroup = new THREE.Group();
  private readonly normalPreviewGroup = new THREE.Group();
  private readonly bankPreviewGroup = new THREE.Group();
  private bankPreviewKey: string | null = null;
  private structurePreviewKind: PropType | null = null;
  private desertVariantStep: Record<DesertFloraVariant, number> = {
    oasis: 0,
    cactus: 0,
    dry_scrub: 0,
  };
  private detailVariantStep: Partial<Record<DetailVariant, number>> = {
    bush_moss: 0,
    flowers_wild: 0,
    rocks_moss: 0,
  };
  private lampVariantStep: Record<LampVariant, number> = {
    iron: 0,
    garden: 0,
    harbor: 0,
  };
  private previewCherryTree: THREE.Group | null = null;
  private previewPineTree: THREE.Group | null = null;
  private readonly bridgePreviewMesh: THREE.Mesh;
  private bridgePreviewMode: 'flat' | 'overpass' | null = null;
  private readonly trackPreviewGroup = new THREE.Group();
  private readonly trackPreviewBridgeGroup = new THREE.Group();
  private trackPreviewEnabled = false;
  private readonly roadPreviewGroup = new THREE.Group();
  private readonly roadPreviewBridgeGroup = new THREE.Group();
  private roadPreviewMode: 'flat' | 'bridge' | null = null;
  private readonly tunnelPreviewGroup = new THREE.Group();
  private tunnelPreviewEnabled = false;
  private tunnelGridHelper: THREE.GridHelper;
  private levelLockFloorRing: THREE.Mesh;
  private levelLockFloorMat: THREE.MeshBasicMaterial;
  private levelLockCornerLines: THREE.LineSegments;
  private levelLockLineMat: THREE.LineBasicMaterial;
  private readonly undergroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.36);
  private tunnelXRayEnabled = false;
  private tunnelFpvCutout = false;
  private xrayLevel = 1; // 1 = Nível 0 (0.36), 2 = Nível +1 (0.92), 3 = Nível +2 (1.48)
  private buildLevelLock: number | null = null; // null = Auto surface raycast
  private rampPreviewMode: 'terrain' | 'bridge' | 'road' | null = null;
  private rampRotStep = 0;
  private readonly bridgeRampPreviewGroup = new THREE.Group();
  private readonly roadRampPreviewGroup = new THREE.Group();
  private lampRotStep = 0;
  private lastHoveredTile: TileData | null = null;
  private lastHoveredPoint: THREE.Vector3 | null = null;
  private readonly tracks: TrackNetwork;
  public readonly roads: RoadNetwork;
  private readonly streams: StreamNetwork;
  private readonly cars: CarSystem;
  private readonly train: TrainSystem;
  private waterMesh!: THREE.Mesh;
  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly rippleStates: { x: number; z: number; age: number; maxAge: number }[] = [];
  private readonly rippleDummy = new THREE.Object3D();
  private waterTileCoords: { x: number; z: number }[] = [];
  private static readonly MAX_ACTIVE_POINT_LIGHTS = 10;
  private readonly lampLightPool: THREE.PointLight[] = [];
  private readonly lampLightScratch: { mesh: THREE.Group; lightOffset: THREE.Vector3; phase: number; isFootbridge: boolean }[] = [];
  private readonly lightPosScratch = new THREE.Vector3();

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

  private static readonly MAX_UNDO_HISTORY = 40;
  private readonly undoStack: string[] = [];
  private readonly redoStack: string[] = [];
  private pendingBatchSnapshot: string | null = null;
  private placementRotStep = 0;
  private autoRotateTrees = true;
  private readonly elevatedBridgeRamps = new Map<string, [number, number]>();
  public onStationStop?: () => void;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);

    this.tracks = new TrackNetwork(
      this.root,
      (gx, gz, level) => {
        const t = this.tiles[gx]?.[gz];
        return t !== undefined && levelForKind(t.kind) <= level && t.rampDir === null;
      },
      (gx, gz) => {
        const t = this.tiles[gx]?.[gz];
        return t ? (t.kind === 'water' ? 0.08 : t.topY) : 0.14;
      },
      (gx, gz, level) => {
        const t = this.tiles[gx]?.[gz];
        if (!t) return false;
        if (t.prop || (t.extraLamps && t.extraLamps.length > 0)) return true;
        // Check any lower track OR road nodes strictly below this viaduct level
        for (const n of this.tracks.getNodesAt(gx, gz)) {
          if (n.level < level) return true;
        }
        for (const rn of this.roads.getNodesAt(gx, gz)) {
          if (rn.level < level) return true;
        }
        return false;
      },
    );
    this.tracks.setGridSize(this.gridSize);
    this.roads = new RoadNetwork(this.root, this.gridSize);
    this.roads.setPierBlockedChecker((gx, gz, level) => {
      const t = this.tiles[gx]?.[gz];
      if (!t) return false;
      if (level > this.getSurfaceLevel(t) && (t.prop || (t.extraLamps && t.extraLamps.length > 0))) {
        return true;
      }
      for (const n of this.tracks.getNodesAt(gx, gz)) {
        if (!n.isTunnel && n.level < level) return true;
      }
      for (const rn of this.roads.getNodesAt(gx, gz)) {
        if (rn.level < level) return true;
      }
      return false;
    });
    this.tracks.setRoadChecker((gx, gz, lvl) => this.roads.hasNode(gx, gz, lvl));
    this.tracks.setLowerRoadChecker((gx, gz, maxLevel) => {
      const lower = this.roads
        .getNodesAt(gx, gz)
        .filter((n) => n.level < maxLevel)
        .sort((a, b) => b.level - a.level);
      if (lower.length === 0) return null;
      const top = lower[0];
      return this.roads.getConnectedNeighbors(top).map((nb) => {
        const d = TRACK_DIRS.find((item) => item.key === nb.dir)!;
        return { dx: d.dx, dz: d.dz };
      });
    });
    this.tracks.setShallowStreamChecker((gx, gz, level) => {
      const t = this.tiles[gx]?.[gz];
      return Boolean(t && t.hasStream && t.kind !== 'water' && this.getSurfaceLevel(t) === level);
    });
    this.streams = new StreamNetwork(this.root);
    this.streams.setSurfaceOccupiedChecker((gx, gz) => {
      const t = this.tiles[gx]?.[gz];
      if (!t) return false;
      const surfLvl = this.getSurfaceLevel(t);
      return (
        this.roads.hasNode(gx, gz, surfLvl) ||
        this.tracks.getNodesAt(gx, gz).some((n) => !n.isTunnel && n.level === surfLvl)
      );
    });
    this.cars = new CarSystem(this.root, this.roads, (gx, gz, lvl) =>
      this.tracks.hasNode(gx, gz, lvl),
    );
    this.train = new TrainSystem(this.root);

    this.root.add(this.baseGroup);
    // Fixed PointLight pool: keeps WebGL shader program constant (zero recompiles on lamp placement)
    for (let i = 0; i < DioramaScene.MAX_ACTIVE_POINT_LIGHTS; i++) {
      const pl = new THREE.PointLight(0xffb85c, 0, 3.8, 1.6);
      pl.visible = true;
      this.root.add(pl);
      this.lampLightPool.push(pl);
    }
    this.buildTabletopBase();
    this.buildTerrain(true);
    this.buildStarterTracks();
    this.buildStarterProps();

    // Lightweight single-draw-call rain ripples over water tiles (hidden when dry)
    const rippleGeo = new THREE.RingGeometry(0.08, 0.11, 14);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xe6f6fa,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, 12);
    this.rippleMesh.visible = false;
    this.rippleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.rippleMesh);
    for (let i = 0; i < 12; i++) {
      this.rippleStates.push({ x: 0, z: 0, age: Math.random() * 1.1, maxAge: 0.9 + Math.random() * 0.4 });
    }
    this.refreshWaterTileCoords();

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

    // Translucent sloped track/viaduct ramp preview (local -Z rises by LEVEL_STEP over 1 tile)
    const slopeAngle = Math.atan2(LEVEL_STEP, TILE_SIZE);
    const slopeLen = Math.hypot(TILE_SIZE, LEVEL_STEP);
    const rDeckMat = new THREE.MeshStandardMaterial({
      color: 0xd9d2c4,
      transparent: true,
      opacity: 0.5,
      roughness: 0.9,
      depthWrite: false,
    });
    const rWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8f6b47,
      transparent: true,
      opacity: 0.55,
      roughness: 0.85,
      depthWrite: false,
    });
    const rRailMat = new THREE.MeshStandardMaterial({
      color: 0x625a54,
      transparent: true,
      opacity: 0.65,
      roughness: 0.55,
      depthWrite: false,
    });
    const brSlope = new THREE.Group();
    brSlope.rotation.x = slopeAngle;
    const brDeck = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, slopeLen), rDeckMat);
    brDeck.position.set(0, -0.04, 0);
    brSlope.add(brDeck);
    for (let i = -2; i <= 2; i++) {
      const sl = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.032, 0.09), rWoodMat);
      sl.position.set(0, 0.016, i * (slopeLen / 5));
      brSlope.add(sl);
    }
    for (const sx of [-0.15, 0.15]) {
      const rl = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, slopeLen), rRailMat);
      rl.position.set(sx, 0.042, 0);
      brSlope.add(rl);
    }
    for (const sx of [-0.43, 0.43]) {
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.032, slopeLen), rWoodMat);
      topRail.position.set(sx, 0.17, 0);
      brSlope.add(topRail);
      for (const fz of [-slopeLen * 0.42, 0, slopeLen * 0.42]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.19, 0.042), rWoodMat);
        post.position.set(sx, 0.095, fz);
        brSlope.add(post);
      }
    }
    this.bridgeRampPreviewGroup.add(brSlope);
    this.bridgeRampPreviewGroup.visible = false;
    this.root.add(this.bridgeRampPreviewGroup);

    // Translucent sloped vintage asphalt ramp preview (local -Z rises by LEVEL_STEP over 1 tile)
    const rAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x76787d,
      transparent: true,
      opacity: 0.55,
      roughness: 0.88,
      depthWrite: false,
    });
    const rDashMat = new THREE.MeshStandardMaterial({
      color: 0xd8d1c2,
      transparent: true,
      opacity: 0.65,
      roughness: 0.85,
      depthWrite: false,
    });
    const rrSlope = new THREE.Group();
    rrSlope.rotation.x = slopeAngle;
    const rrBase = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, slopeLen), rDeckMat);
    rrBase.position.set(0, -0.04, 0);
    rrSlope.add(rrBase);
    const rrStrip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.018, slopeLen), rAsphaltMat);
    rrStrip.position.set(0, 0.009, 0);
    rrSlope.add(rrStrip);
    for (const dz of [-slopeLen * 0.24, slopeLen * 0.24]) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.028, 0.14), rDashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(0, 0.02, dz);
      rrSlope.add(dash);
    }
    for (const sx of [-1, 1]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, slopeLen), rDeckMat);
      parapet.position.set(sx * 0.275, 0.055, 0);
      rrSlope.add(parapet);
    }
    this.roadRampPreviewGroup.add(rrSlope);
    this.roadRampPreviewGroup.visible = false;
    this.root.add(this.roadRampPreviewGroup);

    this.tunnelGridHelper = new THREE.GridHelper(this.gridSize, this.gridSize, 0xfff4d6, 0xfff4d6);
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

    this.levelLockFloorMat = new THREE.MeshBasicMaterial({
      color: 0xfff4d6,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.levelLockFloorRing = new THREE.Mesh(hoverGeo, this.levelLockFloorMat);
    this.levelLockFloorRing.visible = false;
    this.root.add(this.levelLockFloorRing);

    const cornerOff = 0.46 * Math.SQRT1_2; // Matches exact outer corners of hoverGeo square
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          -cornerOff, 0, -cornerOff, -cornerOff, 1, -cornerOff,
          cornerOff, 0, -cornerOff, cornerOff, 1, -cornerOff,
          cornerOff, 0, cornerOff, cornerOff, 1, cornerOff,
          -cornerOff, 0, cornerOff, -cornerOff, 1, cornerOff,
        ],
        3,
      ),
    );
    this.levelLockLineMat = new THREE.LineBasicMaterial({
      color: 0xfff4d6,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.levelLockCornerLines = new THREE.LineSegments(lineGeo, this.levelLockLineMat);
    this.levelLockCornerLines.visible = false;
    this.root.add(this.levelLockCornerLines);

    this.structurePreviewGroup.add(this.normalPreviewGroup, this.bankPreviewGroup);
    this.bankPreviewGroup.visible = false;
    this.structurePreviewGroup.visible = false;
    this.root.add(this.structurePreviewGroup);

    const bridgePreviewMat = new THREE.MeshStandardMaterial({
      color: 0xc29363,
      transparent: true,
      opacity: 0.55,
      roughness: 0.78,
      depthWrite: false,
    });
    this.bridgePreviewMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.08, 0.96),
      bridgePreviewMat,
    );
    this.bridgePreviewMesh.visible = false;
    this.root.add(this.bridgePreviewMesh);

    // Translucent track preview (ties + two steel rails)
    const pTieMat = new THREE.MeshStandardMaterial({
      color: 0x8f6242,
      transparent: true,
      opacity: 0.55,
      roughness: 0.85,
      depthWrite: false,
    });
    const pRailMat = new THREE.MeshStandardMaterial({
      color: 0x6f7378,
      transparent: true,
      opacity: 0.6,
      roughness: 0.5,
      metalness: 0.4,
      depthWrite: false,
    });
    const tieGeo = new THREE.BoxGeometry(0.56, 0.04, 0.1);
    for (const tz of [-0.34, -0.11, 0.11, 0.34]) {
      const tie = new THREE.Mesh(tieGeo, pTieMat);
      tie.position.set(0, 0.02, tz);
      this.trackPreviewGroup.add(tie);
    }
    const railGeo = new THREE.BoxGeometry(0.055, 0.045, 0.96);
    for (const rx of [-0.19, 0.19]) {
      const rail = new THREE.Mesh(railGeo, pRailMat);
      rail.position.set(rx, 0.05, 0);
      this.trackPreviewGroup.add(rail);
    }
    // Stone viaduct deck + cozy railings shown when placing a track above ground level (locked level > surface)
    const pDeckMat = new THREE.MeshStandardMaterial({
      color: 0xd6cfc2,
      transparent: true,
      opacity: 0.5,
      roughness: 0.88,
      depthWrite: false,
    });
    const pFenceMat = new THREE.MeshStandardMaterial({
      color: 0x8c5e3a,
      transparent: true,
      opacity: 0.52,
      roughness: 0.84,
      depthWrite: false,
    });
    const pTrackDeck = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.96), pDeckMat);
    pTrackDeck.position.set(0, -0.02, 0);
    this.trackPreviewBridgeGroup.add(pTrackDeck);
    for (const fx of [-0.43, 0.43]) {
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.96), pFenceMat);
      topRail.position.set(fx, 0.16, 0);
      this.trackPreviewBridgeGroup.add(topRail);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.96), pFenceMat);
      midRail.position.set(fx, 0.09, 0);
      this.trackPreviewBridgeGroup.add(midRail);
      for (const fz of [-0.42, 0, 0.42]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.19, 0.045), pFenceMat);
        post.position.set(fx, 0.095, fz);
        this.trackPreviewBridgeGroup.add(post);
      }
    }
    this.trackPreviewBridgeGroup.visible = false;
    this.trackPreviewGroup.add(this.trackPreviewBridgeGroup);
    this.trackPreviewGroup.visible = false;
    this.root.add(this.trackPreviewGroup);

    // Translucent vintage road & road-bridge preview
    const pAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x76787d,
      transparent: true,
      opacity: 0.55,
      roughness: 0.88,
      depthWrite: false,
    });
    const pDashMat = new THREE.MeshStandardMaterial({
      color: 0xd8d1c2,
      transparent: true,
      opacity: 0.65,
      roughness: 0.85,
      depthWrite: false,
    });
    const pBridgeStoneMat = new THREE.MeshStandardMaterial({
      color: 0xa69f94,
      transparent: true,
      opacity: 0.5,
      roughness: 0.9,
      depthWrite: false,
    });
    const pRoadStrip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.016, 0.96), pAsphaltMat);
    pRoadStrip.position.set(0, 0.008, 0);
    this.roadPreviewGroup.add(pRoadStrip);
    for (const dz of [-0.24, 0.24]) {
      const pDash = new THREE.Mesh(new THREE.PlaneGeometry(0.028, 0.14), pDashMat);
      pDash.rotation.x = -Math.PI / 2;
      pDash.position.set(0, 0.018, dz);
      this.roadPreviewGroup.add(pDash);
    }
    const pDeck = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 0.98), pBridgeStoneMat);
    pDeck.position.set(0, -0.04, 0);
    this.roadPreviewBridgeGroup.add(pDeck);
    for (const sx of [-1, 1]) {
      const pParapet = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.98), pBridgeStoneMat);
      pParapet.position.set(sx * 0.275, 0.055, 0);
      this.roadPreviewBridgeGroup.add(pParapet);
    }
    this.roadPreviewBridgeGroup.visible = false;
    this.roadPreviewGroup.add(this.roadPreviewBridgeGroup);
    this.roadPreviewGroup.visible = false;
    this.root.add(this.roadPreviewGroup);

    // Translucent arched tunnel portal preview (matches TrackNetwork.collectTunnelPortalGeometries)
    const pStoneMat = new THREE.MeshStandardMaterial({
      color: 0xc4bdb0,
      transparent: true,
      opacity: 0.55,
      roughness: 0.85,
      depthWrite: false,
    });
    const pBrickMat = new THREE.MeshStandardMaterial({
      color: 0xb85d44,
      transparent: true,
      opacity: 0.62,
      roughness: 0.85,
      depthWrite: false,
    });
    const pDarkMat = new THREE.MeshBasicMaterial({
      color: 0x1d1b19,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const sx of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.52, 0.1), pStoneMat);
      pillar.position.set(sx * 0.34, 0.26, 0);
      this.tunnelPreviewGroup.add(pillar);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.09, 0.16), pStoneMat);
    lintel.position.set(0, 0.585, 0.04);
    this.tunnelPreviewGroup.add(lintel);
    const archR = 0.23;
    const springY = 0.28;
    const openShape = new THREE.Shape();
    openShape.moveTo(-archR, 0);
    openShape.lineTo(archR, 0);
    openShape.lineTo(archR, springY);
    openShape.absarc(0, springY, archR, 0, Math.PI, false);
    openShape.lineTo(-archR, 0);
    const opening = new THREE.Mesh(new THREE.ShapeGeometry(openShape, 10), pDarkMat);
    opening.position.set(0, 0, 0.018);
    this.tunnelPreviewGroup.add(opening);
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI * (i + 0.5)) / 7;
      const bMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.075, 0.09), pBrickMat);
      bMesh.position.set(Math.cos(a) * (archR + 0.04), springY + Math.sin(a) * (archR + 0.04), 0.03);
      bMesh.rotation.z = a - Math.PI / 2;
      this.tunnelPreviewGroup.add(bMesh);
    }
    this.tunnelPreviewGroup.visible = false;
    this.root.add(this.tunnelPreviewGroup);
  }

  public setTunnelXRay(enabled: boolean, level?: number): void {
    const nextLevel =
      level !== undefined ? THREE.MathUtils.clamp(level, 1, 6) : this.xrayLevel;
    if (this.tunnelXRayEnabled === enabled && this.xrayLevel === nextLevel) {
      return;
    }
    this.tunnelXRayEnabled = enabled;
    this.xrayLevel = nextLevel;
    const planeLvl = this.buildLevelLock ?? this.xrayLevel;
    const levelY = 0.36 + (planeLvl - 1) * LEVEL_STEP;
    this.undergroundPlane.constant = -levelY;
    this.tunnelGridHelper.position.y = levelY + 0.005;
    this.tunnelGridHelper.visible = enabled || this.buildLevelLock !== null;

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
      const changed = mat.transparent !== fade;
      mat.transparent = fade;
      mat.opacity = fade ? 0.18 : 1;
      mat.depthWrite = !fade;
      if (changed) mat.needsUpdate = true;
    }

    // Reduce GPU overdraw & shadow pass work:
    // - Fade only the layer immediately above xrayLevel (xrayLevel + 1)
    // - Hide terrain/snow caps strictly higher than xrayLevel + 1 while X-Ray is active
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
        const tile = this.tiles[x][z];
        const tileLvl = levelForKind(tile.kind);
        const faded = enabled && this.xrayLevel < tileLvl;
        const hideUpper = enabled && tileLvl > this.xrayLevel + 1;
        const hideFpv = this.tunnelFpvCutout && this.tracks.isTunnel(x, z);
        if (tile.mesh) {
          tile.mesh.visible = !(hideUpper || hideFpv);
          tile.mesh.castShadow = !faded;
          tile.mesh.receiveShadow = !faded;
        }
        if (tile.snowCap) {
          tile.snowCap.visible = !(hideUpper || hideFpv);
          tile.snowCap.castShadow = !faded && tile.kind === 'summit';
          tile.snowCap.receiveShadow = !faded;
        }
      }
    }
    this.syncTerrainInstances();

    this.tracks.setXRay(enabled, this.xrayLevel);
    this.roads.setXRay(enabled, this.xrayLevel);
    this.cars.setXRay(enabled, this.xrayLevel);
    this.streams.setXRay(enabled);
    this.setHoveredTile(this.lastHoveredTile);
  }

  public setTunnelFpvCutout(enabled: boolean): void {
    if (this.tunnelFpvCutout === enabled) return;
    this.tunnelFpvCutout = enabled;
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
        const tile = this.tiles[x][z];
        if (!this.tracks.isTunnel(x, z)) continue;
        const tileLvl = levelForKind(tile.kind);
        const hideXRay = this.tunnelXRayEnabled && tileLvl > this.xrayLevel + 1;
        const visible = !(enabled || hideXRay);
        if (tile.mesh) tile.mesh.visible = visible;
        if (tile.snowCap) tile.snowCap.visible = visible;
      }
    }
    this.syncTerrainInstances();
  }

  public isXRayEnabled(): boolean {
    return this.tunnelXRayEnabled;
  }

  public getXRayLevel(): number {
    return this.xrayLevel;
  }

  public getBuildLevelLock(): number | null {
    return this.buildLevelLock;
  }

  public setBuildLevelLock(level: number | null): void {
    this.buildLevelLock = level;
    const planeLvl = level ?? this.xrayLevel;
    const planeY = 0.36 + (planeLvl - 1) * LEVEL_STEP;
    this.undergroundPlane.constant = -planeY;
    this.tunnelGridHelper.position.y = planeY + 0.005;
    this.tunnelGridHelper.visible = this.tunnelXRayEnabled || level !== null;
    this.updateBridgePreview(this.lastHoveredTile);
    this.updateRoadPreview(this.lastHoveredTile);
  }

  public getTileHitFromRay(ray: THREE.Ray): { tile: TileData; point: THREE.Vector3 } | null {
    const hit = new THREE.Vector3();
    if (!ray.intersectPlane(this.undergroundPlane, hit)) return null;
    const gx = Math.floor(hit.x + this.half);
    const gz = Math.floor(hit.z + this.half);
    const tile = this.tiles[gx]?.[gz];
    if (!tile) return null;
    return { tile, point: hit };
  }

  public getTileFromRay(ray: THREE.Ray): TileData | null {
    return this.getTileHitFromRay(ray)?.tile ?? null;
  }

  public getRaycastTargets(): THREE.Object3D[] {
    this.flushTerrainInstancesIfDirty();
    return this.raycastTargets;
  }

  public getTileFromObject(obj: THREE.Object3D, instanceId?: number): TileData | null {
    if (obj instanceof THREE.InstancedMesh && instanceId !== undefined) {
      const bucket = obj.userData.terrainBucket as number | undefined;
      if (bucket !== undefined) {
        return this.terrainBucketTiles[bucket]?.[instanceId] ?? null;
      }
    }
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

  public getTrackLevelsAt(gx: number, gz: number): number[] {
    return this.tracks.getNodesAt(gx, gz).map((n) => n.level);
  }

  public getRoadLevelsAt(gx: number, gz: number): number[] {
    return this.roads.getNodesAt(gx, gz).map((n) => n.level);
  }

  public removeStrokeNode(
    tile: TileData,
    kind: 'track' | 'road',
    level: number,
  ): boolean {
    if (kind === 'track') {
      const removed = this.tracks.removeNode(tile.gx, tile.gz, level, false);
      if (!removed) return false;
      this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${level}`);
      if (tile.rampDir && !tile.manualRamp && level === this.getSurfaceLevel(tile)) {
        this.applyTileRamp(tile, null, tile.elevation);
      }
      this.syncRampsAndTracks();
      this.syncRoads();
      this.refreshWaterTileCoords();
      return true;
    }
    const removed = this.roads.removeNode(tile.gx, tile.gz, level);
    if (!removed) return false;
    if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
    this.syncRoads();
    if (this.tracks.getNodesAt(tile.gx, tile.gz).some((n) => n.level >= level)) {
      this.syncRampsAndTracks();
    }
    return true;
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

  public setHoveredTile(tile: TileData | null, hitPoint?: THREE.Vector3 | null): void {
    this.lastHoveredTile = tile;
    this.lastHoveredPoint = hitPoint ?? null;
    if (!tile) {
      this.hoverIndicator.visible = false;
      this.levelLockFloorRing.visible = false;
      this.levelLockCornerLines.visible = false;
      this.rampPreviewMesh.visible = false;
      this.bridgeRampPreviewGroup.visible = false;
      this.roadRampPreviewGroup.visible = false;
      this.structurePreviewGroup.visible = false;
      this.bridgePreviewMesh.visible = false;
      this.trackPreviewGroup.visible = false;
      this.roadPreviewGroup.visible = false;
      this.tunnelPreviewGroup.visible = false;
      this.tracks.setHoveredSwitchTile(null, null, null);
      return;
    }
    const world = this.gridToWorld(tile.gx, tile.gz);
    const surfLvl = this.getSurfaceLevel(tile);
    const activePlaneLvl = this.tunnelXRayEnabled
      ? this.xrayLevel
      : this.buildLevelLock !== null
        ? this.buildLevelLock
        : null;
    const planeY = activePlaneLvl !== null
      ? 0.36 + (activePlaneLvl - 1) * LEVEL_STEP + 0.025
      : tile.topY + 0.025;
    const hoverMat = this.hoverIndicator.material as THREE.MeshBasicMaterial;
    this.hoverIndicator.position.set(world.x, planeY, world.z);
    this.hoverIndicator.visible = true;

    if (this.buildLevelLock !== null && !this.tunnelXRayEnabled) {
      const blocked = this.buildLevelLock < surfLvl;
      const guideHex = blocked ? 0xe86b5e : 0xfff4d6;
      hoverMat.color.setHex(guideHex);
      this.levelLockFloorMat.color.setHex(guideHex);
      this.levelLockLineMat.color.setHex(guideHex);
      const groundY = tile.topY + 0.018;
      const spanY = planeY - groundY;
      if (Math.abs(spanY) > 0.08) {
        this.levelLockFloorRing.position.set(world.x, groundY, world.z);
        this.levelLockFloorRing.visible = true;
        this.levelLockCornerLines.position.set(world.x, Math.min(groundY, planeY), world.z);
        this.levelLockCornerLines.scale.set(1, Math.abs(spanY), 1);
        this.levelLockCornerLines.visible = true;
      } else {
        this.levelLockFloorRing.visible = false;
        this.levelLockCornerLines.visible = false;
      }
    } else {
      hoverMat.color.setHex(0xfff4d6);
      this.levelLockFloorRing.visible = false;
      this.levelLockCornerLines.visible = false;
    }

    const activeLvl = this.tunnelXRayEnabled ? this.xrayLevel : surfLvl;
    const entryDir = this.tracks.isTJunction(tile.gx, tile.gz, activeLvl)
      ? this.train.getApproachEntryDir(this.tracks, tile.gx, tile.gz, activeLvl)
      : null;
    this.tracks.setHoveredSwitchTile(tile.gx, tile.gz, activeLvl, entryDir);
    this.updateRampPreview(tile);
    this.updateStructurePreview(tile);
    this.updateBridgePreview(tile);
    this.updateTrackPreview(tile);
    this.updateRoadPreview(tile);
    this.updateTunnelPreview(tile, this.lastHoveredPoint);
  }

  public setTrackPreviewEnabled(enabled: boolean): void {
    this.trackPreviewEnabled = enabled;
    this.updateTrackPreview(this.lastHoveredTile);
  }

  public setRoadPreviewMode(mode: 'flat' | 'bridge' | null): void {
    this.roadPreviewMode = mode;
    this.updateRoadPreview(this.lastHoveredTile);
  }

  private updateRoadPreview(tile: TileData | null): void {
    if (!this.roadPreviewMode || !tile || tile.kind === 'summit') {
      this.roadPreviewGroup.visible = false;
      return;
    }
    const surfLvl = this.getSurfaceLevel(tile);
    let targetLvl: number;
    if (this.roadPreviewMode === 'bridge') {
      if (this.buildLevelLock !== null) {
        targetLvl = Math.max(surfLvl, this.buildLevelLock);
      } else if (tile.kind === 'water') {
        targetLvl = 1;
      } else {
        let adjElev = 0;
        for (const [dx, dz] of [
          [0, -1],
          [0, 1],
          [1, 0],
          [-1, 0],
        ]) {
          for (const n of this.roads.getNodesAt(tile.gx + dx, tile.gz + dz)) {
            if (n.isWater && n.level > surfLvl) adjElev = Math.max(adjElev, n.level);
            if (n.rampDir && n.level + 1 > surfLvl) adjElev = Math.max(adjElev, n.level + 1);
          }
        }
        targetLvl = Math.min(6, adjElev > 0 ? adjElev : surfLvl + 1);
      }
    } else {
      targetLvl = this.buildLevelLock !== null ? this.buildLevelLock : surfLvl;
    }

    if (targetLvl > 6 || this.roads.hasNode(tile.gx, tile.gz, targetLvl)) {
      this.roadPreviewGroup.visible = false;
      return;
    }
    const hasPropBlocking =
      this.roadPreviewMode === 'flat' &&
      Boolean(tile.prop && tile.prop.type !== 'level_crossing') &&
      surfLvl === targetLvl;
    if (hasPropBlocking) {
      this.roadPreviewGroup.visible = false;
      return;
    }

    const isBridgeStyle =
      this.roadPreviewMode === 'bridge' ||
      targetLvl > surfLvl ||
      (tile.kind === 'water' && targetLvl === 1);
    this.roadPreviewBridgeGroup.visible = isBridgeStyle;

    // Auto-align preview axis with an adjacent road on the same level (or connected ramp)
    let rotY = 0;
    for (const d of TRACK_DIRS) {
      const nb = this.roads.getNode(tile.gx + d.dx, tile.gz + d.dz, targetLvl);
      const below = this.roads.getNode(tile.gx + d.dx, tile.gz + d.dz, targetLvl - 1);
      if (nb || (below && below.rampDir)) {
        rotY = d.dx !== 0 ? Math.PI / 2 : 0;
        break;
      }
    }

    const world = this.gridToWorld(tile.gx, tile.gz);
    const baseSurfaceY =
      isBridgeStyle || this.buildLevelLock !== null
        ? 0.36 + (targetLvl - 1) * LEVEL_STEP
        : tile.topY;
    this.roadPreviewGroup.position.set(world.x, baseSurfaceY + 0.008, world.z);
    this.roadPreviewGroup.rotation.y = rotY;
    this.roadPreviewGroup.visible = true;
  }

  private updateTrackPreview(tile: TileData | null): void {
    if (!this.trackPreviewEnabled || !tile || tile.kind === 'summit') {
      this.trackPreviewGroup.visible = false;
      return;
    }
    const surfLvl = this.getSurfaceLevel(tile);
    const targetLvl = this.tunnelXRayEnabled
      ? this.xrayLevel
      : this.buildLevelLock !== null
        ? this.buildLevelLock
        : surfLvl;
    if (
      targetLvl < surfLvl ||
      targetLvl > 6 ||
      (targetLvl === surfLvl && tile.prop) ||
      this.tracks.hasNode(tile.gx, tile.gz, targetLvl)
    ) {
      this.trackPreviewGroup.visible = false;
      return;
    }
    const isBridgeStyle =
      targetLvl > surfLvl ||
      (tile.kind === 'water' && targetLvl === 1) ||
      (Boolean(tile.hasStream) && targetLvl === surfLvl);
    this.trackPreviewBridgeGroup.visible = isBridgeStyle;

    const world = this.gridToWorld(tile.gx, tile.gz);
    const baseSurfaceY =
      this.tunnelXRayEnabled || this.buildLevelLock !== null
        ? 0.36 + (targetLvl - 1) * LEVEL_STEP
        : tile.topY;
    // Align preview axis with an adjacent track on the same level if present
    let rotY = 0;
    for (const d of TRACK_DIRS) {
      const nb = this.tracks.getNodeAt(tile.gx + d.dx, tile.gz + d.dz, targetLvl);
      if (nb && !nb.isTunnel) {
        rotY = d.dx !== 0 ? Math.PI / 2 : 0;
        break;
      }
    }
    this.trackPreviewGroup.position.set(world.x, baseSurfaceY + 0.01, world.z);
    this.trackPreviewGroup.rotation.y = rotY;
    this.trackPreviewGroup.visible = true;
  }

  public setBridgePreviewMode(mode: 'flat' | 'overpass' | null): void {
    this.bridgePreviewMode = mode;
    this.updateBridgePreview(this.lastHoveredTile);
  }

  private updateBridgePreview(tile: TileData | null): void {
    if (!this.bridgePreviewMode || !tile || tile.kind === 'summit') {
      this.bridgePreviewMesh.visible = false;
      return;
    }
    const surfLvl = this.getSurfaceLevel(tile);
    const targetLvl =
      this.buildLevelLock !== null
        ? this.buildLevelLock
        : this.tunnelXRayEnabled
          ? this.xrayLevel
          : this.bridgePreviewMode === 'overpass'
            ? surfLvl + 1
            : surfLvl;
    if (
      targetLvl < surfLvl ||
      this.tracks.hasNode(tile.gx, tile.gz, targetLvl) ||
      targetLvl > 6
    ) {
      this.bridgePreviewMesh.visible = false;
      return;
    }
    const world = this.gridToWorld(tile.gx, tile.gz);
    const baseSurfaceY = 0.36 + (targetLvl - 1) * LEVEL_STEP;
    this.bridgePreviewMesh.position.set(world.x, baseSurfaceY + 0.02, world.z);
    this.bridgePreviewMesh.visible = true;
  }

  public setTunnelPreviewEnabled(enabled: boolean): void {
    this.tunnelPreviewEnabled = enabled;
    this.updateTunnelPreview(this.lastHoveredTile, this.lastHoveredPoint);
  }

  private getTunnelLowerCandidates(
    tile: TileData,
    level: number,
  ): (typeof TRACK_DIRS)[number][] {
    return TRACK_DIRS.filter((d) => {
      const nbTile = this.tiles[tile.gx + d.dx]?.[tile.gz + d.dz];
      if (!nbTile) return false;
      const nbNode = this.tracks.getNodeAt(nbTile.gx, nbTile.gz, level);
      if (nbNode?.isTunnel) return false;
      return (
        (levelForKind(nbTile.kind) <= level && nbTile.rampDir === null) ||
        (nbNode !== undefined && !nbNode.isTunnel && nbTile.rampDir === null)
      );
    });
  }

  private pickClosestDir(
    dirs: (typeof TRACK_DIRS)[number][],
    world: { x: number; z: number },
    clickPoint?: THREE.Vector3 | null,
  ): (typeof TRACK_DIRS)[number] {
    let chosen = dirs[0];
    if (!clickPoint || dirs.length <= 1) return chosen;
    const lx = clickPoint.x - world.x;
    const lz = clickPoint.z - world.z;
    let bestDot = -Infinity;
    for (const d of dirs) {
      const dot = lx * d.dx + lz * d.dz;
      if (dot > bestDot) {
        bestDot = dot;
        chosen = d;
      }
    }
    return chosen;
  }

  private updateTunnelPreview(
    tile: TileData | null,
    hitPoint?: THREE.Vector3 | null,
  ): void {
    if (!this.tunnelPreviewEnabled || !tile) {
      this.tunnelPreviewGroup.visible = false;
      return;
    }
    const level = this.resolveTunnelLevel(tile);
    if (level === null) {
      this.tunnelPreviewGroup.visible = false;
      return;
    }
    const lowerCandidates = this.getTunnelLowerCandidates(tile, level);
    if (lowerCandidates.length === 0) {
      this.tunnelPreviewGroup.visible = false;
      return;
    }
    const world = this.gridToWorld(tile.gx, tile.gz);
    if (!hitPoint) {
      this.tunnelPreviewGroup.visible = false;
      return;
    }
    const lx = hitPoint.x - world.x;
    const lz = hitPoint.z - world.z;
    const edgeThreshold = 0.16;
    const chosen = this.pickClosestDir(lowerCandidates, world, hitPoint);
    const chosenDot = lx * chosen.dx + lz * chosen.dz;
    if (chosenDot < edgeThreshold) {
      this.tunnelPreviewGroup.visible = false;
      return;
    }
    const existing = this.tracks.getNodeAt(tile.gx, tile.gz, level);
    if (existing?.isTunnel && existing.tunnelOpenDirs?.has(chosen.key)) {
      this.tunnelPreviewGroup.visible = false;
      return;
    }
    const baseSurfaceY = 0.36 + (level - 1) * LEVEL_STEP;
    this.tunnelPreviewGroup.position.set(
      world.x + chosen.dx * 0.49,
      baseSurfaceY,
      world.z + chosen.dz * 0.49,
    );
    this.tunnelPreviewGroup.lookAt(
      this.tunnelPreviewGroup.position.x + chosen.dx,
      baseSurfaceY,
      this.tunnelPreviewGroup.position.z + chosen.dz,
    );
    this.tunnelPreviewGroup.visible = true;
  }

  private clearPreviewGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
      });
    }
  }

  private makePreviewTranslucent(objRoot: THREE.Object3D): void {
    objRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mat = (obj.material as THREE.Material).clone();
        mat.transparent = true;
        mat.opacity = 0.55;
        mat.depthWrite = false;
        obj.material = mat;
        obj.castShadow = false;
      }
    });
  }

  public setStructurePreviewKind(kind: PropType | null): void {
    if (this.structurePreviewKind === kind) {
      this.updateStructurePreview(this.lastHoveredTile);
      return;
    }
    this.structurePreviewKind = kind;
    this.previewCherryTree = null;
    this.previewPineTree = null;
    this.bankPreviewKey = null;
    this.clearPreviewGroup(this.normalPreviewGroup);
    this.clearPreviewGroup(this.bankPreviewGroup);
    this.normalPreviewGroup.visible = true;
    this.bankPreviewGroup.visible = false;
    if (kind === 'tree') {
      const cherry = createTreeVariantMesh('blossom');
      const pine = createTreeVariantMesh('pine');
      this.makePreviewTranslucent(cherry);
      this.makePreviewTranslucent(pine);
      this.previewCherryTree = cherry;
      this.previewPineTree = pine;
      this.normalPreviewGroup.add(cherry, pine);
    } else if (kind && isTreePropType(kind)) {
      const tree = createTreeVariantMesh(resolveTreeVariant(kind, 0, 0));
      this.makePreviewTranslucent(tree);
      this.normalPreviewGroup.add(tree);
    } else if (kind && isDesertFloraPropType(kind)) {
      const flora = createDesertFloraMesh(kind, this.desertVariantStep[kind]);
      this.makePreviewTranslucent(flora);
      this.normalPreviewGroup.add(flora);
    } else if (kind && isAnimatedPropType(kind)) {
      const { group } = createAnimatedPropMesh(kind);
      this.makePreviewTranslucent(group);
      this.normalPreviewGroup.add(group);
    } else if (kind && isLampPropType(kind)) {
      const lv = resolveLampVariant(kind);
      const { group } = createLampVariantMesh(lv, this.lampVariantStep[lv]);
      this.makePreviewTranslucent(group);
      this.normalPreviewGroup.add(group);
    } else if (kind && isDetailPropType(kind)) {
      const group = createDetailVariantMesh(kind, this.detailVariantStep[kind] ?? 0);
      this.makePreviewTranslucent(group);
      this.normalPreviewGroup.add(group);
    } else if (kind) {
      const { group } = createStationMesh(kind);
      this.makePreviewTranslucent(group);
      this.normalPreviewGroup.add(group);
    }
    this.updateStructurePreview(this.lastHoveredTile);
  }

  public rotateStructure(delta: number): void {
    this.placementRotStep = (((this.placementRotStep + delta) % 4) + 4) % 4;
    this.updateStructurePreview(this.lastHoveredTile);
  }

  private rebuildDesertPreview(kind: DesertFloraVariant): void {
    this.clearPreviewGroup(this.normalPreviewGroup);
    const flora = createDesertFloraMesh(kind, this.desertVariantStep[kind]);
    this.makePreviewTranslucent(flora);
    this.normalPreviewGroup.add(flora);
    this.updateStructurePreview(this.lastHoveredTile);
  }

  private rebuildLampPreview(kind: LampPropType): void {
    this.clearPreviewGroup(this.normalPreviewGroup);
    const lv = resolveLampVariant(kind);
    const { group } = createLampVariantMesh(lv, this.lampVariantStep[lv]);
    this.makePreviewTranslucent(group);
    this.normalPreviewGroup.add(group);
    this.updateStructurePreview(this.lastHoveredTile);
  }

  private rebuildDetailPreview(kind: DetailVariant): void {
    this.clearPreviewGroup(this.normalPreviewGroup);
    const group = createDetailVariantMesh(kind, this.detailVariantStep[kind] ?? 0);
    this.makePreviewTranslucent(group);
    this.normalPreviewGroup.add(group);
    this.updateStructurePreview(this.lastHoveredTile);
  }

  public rotateLamp(delta: number): void {
    this.lampRotStep = (((this.lampRotStep + delta) % 8) + 8) % 8;
    this.updateStructurePreview(this.lastHoveredTile);
  }

  public getLampDirectionLabel(): string {
    const labels = ['Sul', 'SE', 'Leste', 'NE', 'Norte', 'NO', 'Oeste', 'SO'];
    return labels[this.lampRotStep];
  }

  public getStructureDirectionLabel(): string {
    const labels = ['Sul', 'Leste', 'Norte', 'Oeste'];
    return labels[this.placementRotStep];
  }

  private getTwoTilePartner(tile: TileData, rotY: number): TileData | null {
    const rightDx = Math.round(Math.cos(rotY));
    const rightDz = Math.round(-Math.sin(rotY));
    return this.tiles[tile.gx + rightDx]?.[tile.gz + rightDz] ?? null;
  }

  private canOccupyPartner(anchor: TileData, rotY: number): TileData | null {
    const partner = this.getTwoTilePartner(anchor, rotY);
    if (!partner) return null;
    const anchorLvl = this.getSurfaceLevel(anchor);
    if (
      partner.kind === 'water' ||
      partner.kind === 'summit' ||
      partner.prop ||
      this.getSurfaceLevel(partner) !== anchorLvl ||
      this.tracks.hasNode(partner.gx, partner.gz, anchorLvl) ||
      this.roads.hasNode(partner.gx, partner.gz, anchorLvl)
    ) {
      return null;
    }
    return partner;
  }

  private computeSubTileSnap(
    type: LampPropType | DetailPropType,
    world: { x: number; z: number },
    clickPoint?: THREE.Vector3 | null,
  ): { ox: number; oz: number; autoRotY?: number } {
    if (isDetailPropType(type) && isFenceVariant(type)) {
      if (!clickPoint) {
        return type === 'fence_corner'
          ? { ox: -0.44, oz: -0.44, autoRotY: 0 }
          : { ox: 0, oz: -0.46, autoRotY: 0 };
      }
      const lx = clickPoint.x - world.x;
      const lz = clickPoint.z - world.z;
      if (type === 'fence_corner') {
        const sx = lx < 0 ? -1 : 1;
        const sz = lz < 0 ? -1 : 1;
        // Pick rotation so the L-shaped arms (+X, +Z) always point inward into the tile
        const autoRotY =
          sx < 0 && sz < 0 ? 0 : sx < 0 && sz > 0 ? Math.PI / 2 : sx > 0 && sz > 0 ? Math.PI : -Math.PI / 2;
        return { ox: sx * 0.44, oz: sz * 0.44, autoRotY };
      }
      // Straight fence / gate snaps cleanly onto the nearest of the 4 tile edges
      if (Math.abs(lx) >= Math.abs(lz)) {
        return { ox: lx < 0 ? -0.46 : 0.46, oz: 0, autoRotY: Math.PI / 2 };
      }
      return { ox: 0, oz: lz < 0 ? -0.46 : 0.46, autoRotY: 0 };
    }
    if (!clickPoint) return { ox: 0, oz: 0 };
    const snap = (v: number): number => (v < -0.14 ? -0.32 : v > 0.14 ? 0.32 : 0);
    return {
      ox: snap(clickPoint.x - world.x),
      oz: snap(clickPoint.z - world.z),
    };
  }

  private isBankPropType(type: PropType): boolean {
    return isSubTilePropType(type) || isTreePropType(type) || isDesertFloraPropType(type);
  }

  private getLampEntryAtOffset(
    tile: TileData,
    ox: number,
    oz: number,
  ): NonNullable<TileData['prop']> | null {
    const matches = (p: NonNullable<TileData['prop']>): boolean =>
      (isSubTilePropType(p.type) || (Boolean(tile.hasStream) && this.isBankPropType(p.type))) &&
      Math.abs((p.offsetX ?? 0) - ox) < 0.08 &&
      Math.abs((p.offsetZ ?? 0) - oz) < 0.08;
    if (tile.prop && matches(tile.prop)) return tile.prop;
    return tile.extraLamps?.find(matches) ?? null;
  }

  private hasLampAtOffset(tile: TileData, ox: number, oz: number): boolean {
    return this.getLampEntryAtOffset(tile, ox, oz) !== null;
  }

  private getTileLamps(tile: TileData): NonNullable<TileData['prop']>[] {
    const list: NonNullable<TileData['prop']>[] = [];
    if (tile.prop && (isSubTilePropType(tile.prop.type) || (Boolean(tile.hasStream) && this.isBankPropType(tile.prop.type)))) {
      list.push(tile.prop);
    }
    if (tile.extraLamps) list.push(...tile.extraLamps);
    return list;
  }

  public getEyedropperToolAt(
    tile: TileData,
  ):
    | PropType
    | 'track'
    | 'tunnel'
    | 'bridge_flat'
    | 'bridge_ramp'
    | 'road'
    | 'road_bridge'
    | 'road_ramp'
    | null {
    if (tile.prop) return tile.prop.type;
    if (this.tunnelXRayEnabled && this.tracks.isTunnel(tile.gx, tile.gz, this.xrayLevel)) {
      return 'tunnel';
    }
    // Check road nodes on this tile (prefer highest visible level)
    const roadNodes = this.roads
      .getNodesAt(tile.gx, tile.gz)
      .filter((n) => !this.tunnelXRayEnabled || n.level <= this.xrayLevel)
      .sort((a, b) => b.level - a.level);
    if (roadNodes.length > 0) {
      const topRoad = roadNodes[0];
      if (topRoad.rampDir && topRoad.isWater) return 'road_ramp';
      if (topRoad.isWater) return 'road_bridge';
      return 'road';
    }
    // Check elevated rail bridges/ramps before surface track
    const trackNodes = this.tracks
      .getNodesAt(tile.gx, tile.gz)
      .filter((n) => !n.isTunnel && (!this.tunnelXRayEnabled || n.level <= this.xrayLevel))
      .sort((a, b) => b.level - a.level);
    if (trackNodes.length > 0) {
      const topTrack = trackNodes[0];
      if (this.elevatedBridgeRamps.has(`${tile.gx},${tile.gz},${topTrack.level}`)) {
        return 'bridge_ramp';
      }
      if (topTrack.isWater && topTrack.level > this.getSurfaceLevel(tile)) {
        return 'bridge_flat';
      }
      return 'track';
    }
    if (this.isTunnel(tile.gx, tile.gz)) return 'tunnel';
    return null;
  }

  private isSubTileClearOnTrackOrRoad(
    tile: TileData,
    type: PropType,
    ox: number,
    oz: number,
  ): boolean {
    if (!isSubTilePropType(type)) return false;
    if (tile.kind === 'water' || tile.rampDir !== null) return false;
    const surfLvl = this.getSurfaceLevel(tile);
    const trackNode = this.tracks.getNodeAt(tile.gx, tile.gz, surfLvl);
    const roadNode = this.roads.getNode(tile.gx, tile.gz, surfLvl);
    if (!trackNode && !roadNode) return true;
    if (trackNode?.isTunnel || roadNode?.isWater || roadNode?.rampDir) return false;
    if (type === 'fence_corner') return false;

    let blocksNS = false;
    let blocksEW = false;
    if (trackNode) {
      const dirs = TRACK_DIRS.filter((d) => this.tracks.getConnectedNeighbor(trackNode, d) !== null);
      if (dirs.length === 0) return false;
      for (const d of dirs) {
        if (d.key === 'N' || d.key === 'S') blocksNS = true;
        if (d.key === 'E' || d.key === 'W') blocksEW = true;
      }
    }
    if (roadNode) {
      const dirs = this.roads.getConnectedNeighbors(roadNode);
      if (dirs.length === 0) return false;
      for (const nb of dirs) {
        if (nb.dir === 'N' || nb.dir === 'S') blocksNS = true;
        if (nb.dir === 'E' || nb.dir === 'W') blocksEW = true;
      }
    }

    // Curves / T / + / crossings leave no safe margin for trackside props
    if (blocksNS && blocksEW) return false;

    if (isDetailPropType(type) && isFenceVariant(type)) {
      if (blocksNS && Math.abs(oz) > 0.25) return false;
      if (blocksEW && Math.abs(ox) > 0.25) return false;
      return true;
    }

    // Small props (lanterns, benches, bushes, flowers, rocks) must sit on outer grass margin (>= 0.28)
    if (blocksNS && Math.abs(ox) < 0.28) return false;
    if (blocksEW && Math.abs(oz) < 0.28) return false;
    return true;
  }

  private setPreviewInvalidTint(invalid: boolean): void {
    this.structurePreviewGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material as THREE.MeshStandardMaterial;
      if (obj.userData.origColor === undefined) {
        obj.userData.origColor = mat.color.getHex();
        obj.userData.origEmissive = mat.emissive ? mat.emissive.getHex() : 0x000000;
        obj.userData.origEmissiveIntensity = mat.emissiveIntensity ?? 0;
      }
      if (invalid) {
        mat.color.setHex(0xd9534f);
        if (mat.emissive) {
          mat.emissive.setHex(0x8c2420);
          mat.emissiveIntensity = 0.45;
        }
        mat.opacity = 0.45;
      } else {
        mat.color.setHex(obj.userData.origColor);
        if (mat.emissive) {
          mat.emissive.setHex(obj.userData.origEmissive);
          mat.emissiveIntensity = obj.userData.origEmissiveIntensity;
        }
        mat.opacity = 0.55;
      }
    });
  }

  private updateStructurePreview(tile: TileData | null): void {
    if (!this.structurePreviewKind || !tile) {
      this.structurePreviewGroup.visible = false;
      return;
    }
    const isCross = this.structurePreviewKind === 'level_crossing';
    const isFootbridge = this.structurePreviewKind === 'footbridge';
    const isWaterwheel = this.structurePreviewKind === 'waterwheel';
    const isSubTilePreview = isSubTilePropType(this.structurePreviewKind);
    const isTreePreview = isTreePropType(this.structurePreviewKind);
    const isBankDesertPreview =
      isDesertFloraPropType(this.structurePreviewKind) &&
      Boolean(tile.hasStream) &&
      tile.kind !== 'water';
    const isBankOasisPreview =
      this.structurePreviewKind === 'oasis' && isBankDesertPreview;
    const isBankEligible =
      Boolean(tile.hasStream) &&
      tile.kind !== 'water' &&
      (isSubTilePreview || isTreePreview || isBankDesertPreview);
    const world = this.gridToWorld(tile.gx, tile.gz);
    const clickLocalX = this.lastHoveredPoint ? this.lastHoveredPoint.x - world.x : undefined;
    const clickLocalZ = this.lastHoveredPoint ? this.lastHoveredPoint.z - world.z : undefined;
    const bankAnchor = isBankEligible
      ? this.streams.getDryBankAnchor(tile.gx, tile.gz, clickLocalX, clickLocalZ)
      : null;
    const snap = bankAnchor
      ? {
          ox: bankAnchor.ox,
          oz: bankAnchor.oz,
          autoRotY: isBankOasisPreview ? Math.atan2(bankAnchor.nx, bankAnchor.nz) : undefined,
        }
      : isSubTilePreview
        ? this.computeSubTileSnap(this.structurePreviewKind as LampPropType | DetailPropType, world, this.lastHoveredPoint)
        : { ox: 0, oz: 0 };
    const crossLvl = isCross ? this.getCrossingLevelForTile(tile) : this.getSurfaceLevel(tile);
    const autoCrossRot = isCross ? this.getCrossingRotationForTile(tile, crossLvl) : undefined;
    const rotY =
      autoCrossRot !== undefined
        ? autoCrossRot
        : snap.autoRotY !== undefined
          ? snap.autoRotY
          : isSubTilePreview
            ? this.lampRotStep * (Math.PI / 4)
            : this.placementRotStep * (Math.PI / 2);

    const hasTrack = this.tracks.hasNode(tile.gx, tile.gz, crossLvl);
    const hasRoad = this.roads.hasNode(tile.gx, tile.gz, this.getSurfaceLevel(tile));
    const isCrossRamp =
      isCross &&
      (this.elevatedBridgeRamps.has(`${tile.gx},${tile.gz},${crossLvl}`) ||
        (crossLvl === this.getSurfaceLevel(tile) && tile.rampDir !== null));
    const safeSubTileOnPath =
      isSubTilePreview &&
      (hasTrack || hasRoad) &&
      this.isSubTileClearOnTrackOrRoad(tile, this.structurePreviewKind, snap.ox, snap.oz);
    const existingAtSnap =
      isSubTilePreview || isBankEligible ? this.getLampEntryAtOffset(tile, snap.ox, snap.oz) : null;
    const canCycleExistingLamp =
      Boolean(existingAtSnap) &&
      isLampPropType(this.structurePreviewKind) &&
      isLampPropType(existingAtSnap!.type) &&
      resolveLampVariant(existingAtSnap!.type) === resolveLampVariant(this.structurePreviewKind);
    const isInvalid = isCross
      ? !hasTrack || isCrossRamp || Boolean(tile.prop)
      : isFootbridge || isWaterwheel
        ? (tile.kind !== 'water' && !tile.hasStream) || hasTrack || hasRoad || Boolean(tile.prop)
        : tile.kind === 'water' ||
          tile.kind === 'summit' ||
          Boolean(tile.hasStream && (!isBankEligible || !bankAnchor)) ||
          ((hasTrack || hasRoad) && !safeSubTileOnPath) ||
          Boolean(
            tile.prop &&
              !(
                (isSubTilePreview && canHostSubTileProps(tile.prop.type)) ||
                (isBankEligible && this.isBankPropType(tile.prop.type))
              ),
          ) ||
          (isTwoTilePropType(this.structurePreviewKind) && !isBankOasisPreview && !this.canOccupyPartner(tile, rotY)) ||
          Boolean(existingAtSnap && !canCycleExistingLamp);

    const useCompactBankMesh =
      Boolean(bankAnchor) && (isTreePreview || isBankDesertPreview);
    if (useCompactBankMesh && bankAnchor) {
      let key: string;
      let bankScale: number;
      if (isBankOasisPreview) {
        const seed = tile.gx * 5 + tile.gz * 11;
        key = `oasis_${bankAnchor.isWide ? 'pair' : 'single'}_${Math.abs(seed) % 3}`;
        bankScale = bankAnchor.isWide ? 0.94 : 0.8;
        if (this.bankPreviewKey !== key) {
          this.clearPreviewGroup(this.bankPreviewGroup);
          const mesh = createBankPalmMesh(bankAnchor.isWide, seed);
          this.makePreviewTranslucent(mesh);
          this.bankPreviewGroup.add(mesh);
          this.bankPreviewKey = key;
        }
      } else if (this.structurePreviewKind === 'cactus') {
        const seed = tile.gx * 7 + tile.gz * 13;
        key = `cactus_${Math.abs(seed) % 3}`;
        bankScale = bankAnchor.isWide ? 0.88 : 0.76;
        if (this.bankPreviewKey !== key) {
          this.clearPreviewGroup(this.bankPreviewGroup);
          const mesh = createBankCactusMesh(seed);
          this.makePreviewTranslucent(mesh);
          this.bankPreviewGroup.add(mesh);
          this.bankPreviewKey = key;
        }
      } else if (this.structurePreviewKind === 'dry_scrub') {
        const seed = tile.gx * 7 + tile.gz * 13;
        key = `dry_scrub_${Math.abs(seed) % 3}`;
        bankScale = bankAnchor.isWide ? 0.9 : 0.76;
        if (this.bankPreviewKey !== key) {
          this.clearPreviewGroup(this.bankPreviewGroup);
          const mesh = createBankDryScrubMesh(seed);
          this.makePreviewTranslucent(mesh);
          this.bankPreviewGroup.add(mesh);
          this.bankPreviewKey = key;
        }
      } else {
        const variant = resolveTreeVariant(this.structurePreviewKind as TreePropType, tile.gx, tile.gz);
        const seed = tile.gx * 7 + tile.gz * 13;
        key = `tree_${variant}_${Math.abs(seed) % 3}`;
        bankScale = bankAnchor.isWide ? 0.78 : 0.66;
        if (this.bankPreviewKey !== key) {
          this.clearPreviewGroup(this.bankPreviewGroup);
          const mesh = createSingleBankTreeMesh(variant, seed);
          this.makePreviewTranslucent(mesh);
          this.bankPreviewGroup.add(mesh);
          this.bankPreviewKey = key;
        }
      }
      this.normalPreviewGroup.visible = false;
      this.bankPreviewGroup.visible = true;
      this.bankPreviewGroup.scale.setScalar(bankScale);
    } else {
      this.normalPreviewGroup.visible = true;
      this.bankPreviewGroup.visible = false;
      if (this.structurePreviewKind === 'tree' && this.previewCherryTree && this.previewPineTree) {
        const isCherry = (tile.gx + tile.gz) % 3 === 0;
        this.previewCherryTree.visible = isCherry;
        this.previewPineTree.visible = !isCherry;
      }
    }
    this.setPreviewInvalidTint(isInvalid);
    const previewY = isFootbridge
      ? tile.kind === 'water'
        ? 0.36
        : tile.topY + 0.02
      : isWaterwheel
        ? tile.kind === 'water'
          ? 0.14
          : tile.topY - 0.202
        : isCross && (crossLvl > this.getSurfaceLevel(tile) || tile.kind === 'water')
          ? 0.36 + (crossLvl - 1) * LEVEL_STEP + 0.025
          : tile.topY;
    this.structurePreviewGroup.position.set(world.x + snap.ox, previewY, world.z + snap.oz);
    this.structurePreviewGroup.rotation.y = rotY;
    this.structurePreviewGroup.visible = true;
  }

  public setRampPreviewMode(mode: 'terrain' | 'bridge' | 'road' | null): void {
    this.rampPreviewMode = mode;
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
    this.rampPreviewMesh.visible = false;
    this.bridgeRampPreviewGroup.visible = false;
    this.roadRampPreviewGroup.visible = false;

    if (!this.rampPreviewMode || !tile) return;

    const surfaceLvl = this.getSurfaceLevel(tile);
    const dir = this.getCurrentRampDir();
    const world = this.gridToWorld(tile.gx, tile.gz);
    const rotY = Math.atan2(-dir[0], -dir[1]);

    if (this.rampPreviewMode === 'road') {
      if (tile.kind === 'summit') return;
      const targetLvl =
        this.buildLevelLock !== null ? Math.max(surfaceLvl, this.buildLevelLock) : surfaceLvl;
      if (targetLvl >= 6) return;
      const lowY =
        targetLvl === 1 && tile.kind === 'water'
          ? 0.36
          : 0.36 + (targetLvl - 1) * LEVEL_STEP;
      this.roadRampPreviewGroup.position.set(world.x, lowY + LEVEL_STEP / 2 + 0.008, world.z);
      this.roadRampPreviewGroup.rotation.y = rotY;
      this.roadRampPreviewGroup.visible = true;
      return;
    }

    if (this.rampPreviewMode === 'bridge') {
      if (surfaceLvl < 1 || surfaceLvl >= 6 || tile.prop) return;
      let targetLvl =
        this.buildLevelLock !== null && this.buildLevelLock >= surfaceLvl && this.buildLevelLock < 6
          ? this.buildLevelLock
          : this.tunnelXRayEnabled && this.xrayLevel >= surfaceLvl && this.xrayLevel < 6
            ? this.xrayLevel
            : tile.kind === 'water'
              ? 1
              : this.tracks.hasNode(tile.gx, tile.gz, surfaceLvl)
                ? surfaceLvl + 1
                : surfaceLvl;
      if (targetLvl >= 6) return;
      const existing = this.tracks.getNodeAt(tile.gx, tile.gz, targetLvl);
      if (existing && (!existing.isWater || existing.isTunnel)) {
        if (targetLvl + 1 >= 6 || this.tracks.hasNode(tile.gx, tile.gz, targetLvl + 1)) {
          return;
        }
        targetLvl += 1;
      }
      const lowY =
        targetLvl === 1 && tile.kind === 'water'
          ? 0.36
          : 0.36 + (targetLvl - 1) * LEVEL_STEP;
      this.bridgeRampPreviewGroup.position.set(world.x, lowY + LEVEL_STEP / 2 + 0.025, world.z);
      this.bridgeRampPreviewGroup.rotation.y = rotY;
      this.bridgeRampPreviewGroup.visible = true;
      return;
    }

    // Terrain ramp wedge preview
    if (surfaceLvl < 1 || surfaceLvl >= 6 || tile.prop) {
      return;
    }

    const cornerMatch = this.findCornerRampMatch(tile);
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
      const previewLvl =
        this.buildLevelLock !== null && this.buildLevelLock >= surfaceLvl && this.buildLevelLock < 6
          ? this.buildLevelLock
          : this.tunnelXRayEnabled && this.xrayLevel >= surfaceLvl && this.xrayLevel < 6
            ? this.xrayLevel
            : surfaceLvl;
      const lowY =
        previewLvl === 1 && tile.kind === 'water'
          ? 0.36
          : 0.36 + (previewLvl - 1) * LEVEL_STEP;
      const highY = lowY + LEVEL_STEP;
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
    this.syncRoads();
    this.refreshWaterTileCoords();
      this.updateRampPreview(tile);
      return true;
    }

    const dir = this.getCurrentRampDir();
    if (this.hasTunnelPortalBlockingRamp(tile, dir)) {
      return false;
    }
    const isSameManual =
      tile.manualRamp &&
      tile.rampDir !== null &&
      tile.rampDir[0] === dir[0] &&
      tile.rampDir[1] === dir[1];

    const lowY = tile.kind === 'water' ? 0.36 : tile.elevation;
    const highY = tile.kind === 'water' ? 0.92 : tile.elevation + LEVEL_STEP;

    if (isSameManual) {
      tile.manualRamp = false;
      this.applyTileRamp(tile, null, lowY);
    } else {
      tile.manualRamp = true;
      this.applyTileRamp(tile, dir, highY);
    }
    this.syncRampsAndTracks();
    this.syncRoads();
    this.refreshWaterTileCoords();
    this.streams.rebuild(this.tiles, this.gridSize);
    this.updateRampPreview(tile);
    return true;
  }

  /**
   * Intersects a ray with the horizontal plane at the given build level (1-based)
   * and returns the tile directly underneath that 3D point (or null if outside the map).
   */
  public getTileAtRayPlane(ray: THREE.Ray, level: number): TileData | null {
    if (Math.abs(ray.direction.y) < 0.01) return null;
    const planeY = 0.36 + (level - 1) * LEVEL_STEP + 0.03;
    const t = (planeY - ray.origin.y) / ray.direction.y;
    if (t <= 0) return null;
    const hitX = ray.origin.x + ray.direction.x * t;
    const hitZ = ray.origin.z + ray.direction.z * t;
    const gx = Math.floor(hitX + this.gridSize * 0.5);
    const gz = Math.floor(hitZ + this.gridSize * 0.5);
    return this.getTileAt(gx, gz);
  }

  /**
   * Returns the elevated rail bridge/viaduct deck directly under the camera ray
   * if it sits visually in front of the terrain hit point.
   */
  public getElevatedTrackAtRay(
    ray: THREE.Ray,
    terrainHit?: THREE.Vector3 | null,
  ): { tile: TileData; level: number } | null {
    if (this.tunnelXRayEnabled || this.buildLevelLock !== null) return null;
    if (Math.abs(ray.direction.y) < 0.01) return null;
    const maxT = terrainHit
      ? terrainHit.clone().sub(ray.origin).dot(ray.direction)
      : Infinity;
    let best: { tile: TileData; level: number; t: number } | null = null;
    const hitPt = new THREE.Vector3();
    for (const n of this.tracks.getAllNodes()) {
      if (n.isTunnel || !n.isWater) continue;
      const tData = this.tiles[n.gx]?.[n.gz];
      if (!tData || n.level <= this.getSurfaceLevel(tData)) continue;
      const isRamp = this.elevatedBridgeRamps.has(`${n.gx},${n.gz},${n.level}`);
      const deckY = 0.36 + (n.level - 1) * LEVEL_STEP + (isRamp ? LEVEL_STEP * 0.45 : 0.03);
      const t = (deckY - ray.origin.y) / ray.direction.y;
      if (t <= 0 || t >= maxT) continue;
      if (best && t > best.t + 0.01) continue;
      if (best && Math.abs(t - best.t) <= 0.01 && n.level <= best.level) continue;
      hitPt.copy(ray.origin).addScaledVector(ray.direction, t);
      const w = this.gridToWorld(n.gx, n.gz);
      if (Math.abs(hitPt.x - w.x) <= 0.46 && Math.abs(hitPt.z - w.z) <= 0.46) {
        best = { tile: tData, level: n.level, t };
      }
    }
    return best ? { tile: best.tile, level: best.level } : null;
  }

  public getTopBridgeLevelAt(tile: TileData): number | null {
    if (this.buildLevelLock !== null) return this.buildLevelLock;
    if (this.tunnelXRayEnabled) return this.xrayLevel;
    const nodes = this.tracks.getNodesAt(tile.gx, tile.gz).filter((n) => !n.isTunnel);
    if (nodes.length === 0) return null;
    let maxLvl = nodes[0].level;
    for (const n of nodes) {
      if (n.level > maxLvl) maxLvl = n.level;
    }
    return maxLvl;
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
      this.buildLevelLock !== null &&
      this.buildLevelLock >= surfLvl &&
      this.buildLevelLock <= 6 &&
      !this.tracks.hasNode(tile.gx, tile.gz, this.buildLevelLock)
    ) {
      targetLvl = this.buildLevelLock;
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
      tile.rampHighY = 0.36;
    }
    this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${targetLvl}`);

    const world = this.gridToWorld(tile.gx, tile.gz);
    const levelElev = 0.36 + (targetLvl - 1) * LEVEL_STEP;
    const trackY = targetLvl === 1 && tile.kind === 'water' ? 0.385 : levelElev + 0.025;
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
    this.syncRoads();
    this.refreshWaterTileCoords();
    if (this.roads.hasNode(tile.gx, tile.gz, targetLvl) && !tile.prop) {
      this.placeProp(tile, 'level_crossing', true, undefined, undefined, undefined, targetLvl);
    }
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
    this.syncRoads();
    this.refreshWaterTileCoords();
    return targetLvl;
  }

  public placeBridgeRamp(tile: TileData): boolean {
    if (tile.prop) return false;
    const surfLvl = this.getSurfaceLevel(tile);
    if (surfLvl < 1 || surfLvl >= 6) return false;

    const dir = this.getCurrentRampDir();
    let targetLvl =
      this.buildLevelLock !== null && this.buildLevelLock >= surfLvl && this.buildLevelLock < 6
        ? this.buildLevelLock
        : this.tunnelXRayEnabled && this.xrayLevel >= surfLvl && this.xrayLevel < 6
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
        ? (0.36 + 0.92) / 2 + 0.025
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
    this.syncRoads();
    this.refreshWaterTileCoords();
    this.streams.rebuild(this.tiles, this.gridSize);
    this.updateRampPreview(tile);
    return true;
  }

  public canPlaceTrack(tile: TileData): boolean {
    if (tile.kind === 'summit') return false;
    const surfLvl = this.getSurfaceLevel(tile);
    const lvl = this.buildLevelLock !== null ? this.buildLevelLock : surfLvl;
    if (lvl < surfLvl || lvl > 6) return false;
    if (lvl === surfLvl && tile.prop) return false;
    return !this.tracks.hasNode(tile.gx, tile.gz, lvl);
  }

  public placeTrack(tile: TileData, rebuildNow = true): boolean {
    if (!this.canPlaceTrack(tile)) return false;
    const surfLvl = this.getSurfaceLevel(tile);
    const lvl = this.buildLevelLock !== null ? this.buildLevelLock : surfLvl;
    const isElevatedBridge = lvl > surfLvl;
    const world = this.gridToWorld(tile.gx, tile.gz);
    const isShallow = !isElevatedBridge && Boolean(tile.hasStream) && tile.kind !== 'water';
    const levelElev = 0.36 + (lvl - 1) * LEVEL_STEP;
    const trackY = isElevatedBridge
      ? levelElev + 0.025
      : tile.kind === 'water'
        ? 0.385
        : isShallow
          ? tile.topY + 0.075
          : tile.topY + 0.025;
    const added = this.tracks.setNodeWorld(
      tile.gx,
      tile.gz,
      lvl,
      world.x,
      world.z,
      trackY,
      isElevatedBridge || tile.kind === 'water' || isShallow,
      false,
      false,
    );
    if (added && rebuildNow) {
      if (tile.hasStream && lvl === surfLvl) this.streams.rebuild(this.tiles, this.gridSize);
      this.syncRampsAndTracks();
      this.syncRoads();
      this.refreshWaterTileCoords();
      // Auto-place animated level crossing (without stepping stones) when a flat rail crosses a road
      if (
        lvl === surfLvl &&
        tile.kind !== 'water' &&
        tile.rampDir === null &&
        !tile.prop &&
        this.roads.hasNode(tile.gx, tile.gz, lvl)
      ) {
        this.placeProp(tile, 'level_crossing', true);
      } else if (isElevatedBridge && this.roads.hasNode(tile.gx, tile.gz, lvl)) {
        this.syncBridgeCrossingsForTile(tile, lvl);
      }
    }
    return added;
  }

  private hasTunnelPortalBlockingRamp(lower: TileData, dir: [number, number]): boolean {
    const upper = this.tiles[lower.gx + dir[0]]?.[lower.gz + dir[1]];
    if (!upper) return false;
    const d = TRACK_DIRS.find((item) => item.dx === dir[0] && item.dz === dir[1]);
    if (!d) return false;
    const lowerLvl = this.getSurfaceLevel(lower);
    const tunnelNode = this.tracks.getNodeAt(upper.gx, upper.gz, lowerLvl);
    if (!tunnelNode || !tunnelNode.isTunnel) return false;
    return tunnelNode.tunnelOpenDirs?.has(d.opposite) ?? false;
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
    if (this.hasTunnelPortalBlockingRamp(lower, rampDir)) return false;

    lower.manualRamp = true;
    this.applyTileRamp(lower, rampDir, upper.elevation);

    if (!this.hasSurfaceTrack(lower)) {
      this.placeTrack(lower, false);
    }
    if (!this.hasSurfaceTrack(upper)) {
      this.placeTrack(upper, false);
    }
    this.syncRampsAndTracks();
    this.syncRoads();
    this.refreshWaterTileCoords();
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
    if (tile.hasStream) return false;
    const tileLvl = levelForKind(tile.kind);
    return tileLvl > level && !this.tracks.hasNode(tile.gx, tile.gz, level);
  }

  public placeTunnel(
    tile: TileData,
    rebuildNow = true,
    clickPoint?: THREE.Vector3,
  ): boolean {
    const level = this.resolveTunnelLevel(tile);
    if (level === null) return false;

    const world = this.gridToWorld(tile.gx, tile.gz);
    const lowerCandidates = this.getTunnelLowerCandidates(tile, level);

    const edgeThreshold = 0.16;
    const getEdgeChoice = (): (typeof TRACK_DIRS)[number] | null => {
      if (!clickPoint || lowerCandidates.length === 0) return null;
      const chosen = this.pickClosestDir(lowerCandidates, world, clickPoint);
      const lx = clickPoint.x - world.x;
      const lz = clickPoint.z - world.z;
      return lx * chosen.dx + lz * chosen.dz >= edgeThreshold ? chosen : null;
    };

    // Existing tunnel at this level: clicking near a closed exterior edge opens a portal there
    const existing = this.tracks.getNodeAt(tile.gx, tile.gz, level);
    if (existing?.isTunnel) {
      const edgeChoice = getEdgeChoice();
      if (!edgeChoice || existing.tunnelOpenDirs?.has(edgeChoice.key)) return false;
      this.tracks.openTunnelDir(tile.gx, tile.gz, level, edgeChoice.key);
      if (rebuildNow) {
        this.syncRampsAndTracks();
    this.syncRoads();
    this.refreshWaterTileCoords();
      }
      return true;
    }

    if (!this.canPlaceTunnel(tile, level)) return false;

    const trackY = 0.36 + (level - 1) * LEVEL_STEP + 0.025;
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

    // Always connect to adjacent underground tunnels at the same level
    for (const d of TRACK_DIRS) {
      const nbTile = this.tiles[tile.gx + d.dx]?.[tile.gz + d.dz];
      if (!nbTile) continue;
      const nbNode = this.tracks.getNodeAt(nbTile.gx, nbTile.gz, level);
      if (nbNode?.isTunnel) {
        this.tracks.openTunnelDir(tile.gx, tile.gz, level, d.key);
        this.tracks.openTunnelDir(nbTile.gx, nbTile.gz, level, d.opposite);
      }
    }

    // Open an exterior portal ONLY on an explicit edge click (matching the hover preview).
    // Dragging along a mountain edge lays internal tunnel tracks without accidental side portals.
    const edgeChoice = getEdgeChoice();
    if (edgeChoice) {
      this.tracks.openTunnelDir(tile.gx, tile.gz, level, edgeChoice.key);
    }

    if (rebuildNow) {
      this.syncRampsAndTracks();
    this.syncRoads();
    this.refreshWaterTileCoords();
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
    this.syncRoads();
    this.refreshWaterTileCoords();
        return true;
      }
    }
    return false;
  }

  private getCrossingLevelForTile(tile: TileData): number {
    const surfLvl = this.getSurfaceLevel(tile);
    if (
      this.buildLevelLock !== null &&
      this.tracks.hasNode(tile.gx, tile.gz, this.buildLevelLock) &&
      this.roads.hasNode(tile.gx, tile.gz, this.buildLevelLock)
    ) {
      return this.buildLevelLock;
    }
    // Prefer highest level where both a flat rail and a road meet
    const shared = this.tracks
      .getNodesAt(tile.gx, tile.gz)
      .filter(
        (n) =>
          !n.isTunnel &&
          !this.elevatedBridgeRamps.has(`${tile.gx},${tile.gz},${n.level}`) &&
          this.roads.hasNode(tile.gx, tile.gz, n.level),
      )
      .sort((a, b) => b.level - a.level);
    if (shared.length > 0) return shared[0].level;
    return surfLvl;
  }

  private getCrossingRotationForTile(tile: TileData, explicitLevel?: number): number {
    const level = explicitLevel ?? this.getCrossingLevelForTile(tile);
    const node = this.tracks.getNodeAt(tile.gx, tile.gz, level);
    if (!node) return 0;
    const east = this.tracks.getConnectedNeighbor(node, TRACK_DIRS.find((d) => d.key === 'E')!);
    const west = this.tracks.getConnectedNeighbor(node, TRACK_DIRS.find((d) => d.key === 'W')!);
    const north = this.tracks.getConnectedNeighbor(node, TRACK_DIRS.find((d) => d.key === 'N')!);
    const south = this.tracks.getConnectedNeighbor(node, TRACK_DIRS.find((d) => d.key === 'S')!);
    const ew = Boolean(east || west);
    const ns = Boolean(north || south);
    // Default model has track running along Z (N-S); rotate 90° if track runs E-W
    return ew && !ns ? Math.PI / 2 : 0;
  }

  private syncBridgeCrossingsForTile(tile: TileData, level: number): void {
    if (tile.prop) return;
    const trackNode = this.tracks.getNodeAt(tile.gx, tile.gz, level);
    if (!trackNode || trackNode.isTunnel) return;
    if (this.elevatedBridgeRamps.has(`${tile.gx},${tile.gz},${level}`)) return;
    if (level === this.getSurfaceLevel(tile) && tile.rampDir !== null) return;
    const roadNode = this.roads.getNode(tile.gx, tile.gz, level);
    if (!roadNode || roadNode.rampDir !== null) return;
    this.placeProp(tile, 'level_crossing', true, undefined, undefined, undefined, level);
  }

  public placeRoad(tile: TileData, dragFromTile?: TileData | null): boolean {
    if (tile.kind === 'summit') return false;
    const surfLvl = this.getSurfaceLevel(tile);
    const targetLvl = this.buildLevelLock !== null ? this.buildLevelLock : surfLvl;
    const hasPropBlocking =
      Boolean(tile.prop && tile.prop.type !== 'level_crossing') && surfLvl === targetLvl;
    if (hasPropBlocking) return false;

    let isBridge =
      targetLvl > surfLvl ||
      (tile.kind === 'water' && targetLvl === 1) ||
      (Boolean(tile.hasStream) && targetLvl === surfLvl);
    let rampDir: RoadDir | null = null;
    if (tile.rampDir && surfLvl === targetLvl) {
      const [dx, dz] = tile.rampDir;
      rampDir = dx > 0 ? 'E' : dx < 0 ? 'W' : dz > 0 ? 'S' : 'N';
    } else if (
      dragFromTile &&
      this.buildLevelLock === null &&
      tile.kind !== 'water' &&
      dragFromTile.kind !== 'water' &&
      Math.abs(dragFromTile.gx - tile.gx) + Math.abs(dragFromTile.gz - tile.gz) === 1
    ) {
      // Only when actively dragging downhill by 1 level from an existing road: auto-create road ramp
      const prevLvl = this.getSurfaceLevel(dragFromTile);
      if (prevLvl - surfLvl === 1 && this.roads.hasNode(dragFromTile.gx, dragFromTile.gz, prevLvl)) {
        const dx = dragFromTile.gx - tile.gx;
        const dz = dragFromTile.gz - tile.gz;
        rampDir = dx > 0 ? 'E' : dx < 0 ? 'W' : dz > 0 ? 'S' : 'N';
        isBridge = true; // Preserve ramp in syncRoads() without altering terrain mesh
      }
    }
    // Never downgrade an already-placed road ramp when dragging across/re-hitting it with flat road
    const existing = this.roads.getNode(tile.gx, tile.gz, targetLvl);
    if (existing?.rampDir && !rampDir) {
      return false;
    }
    const added = this.roads.addNode(tile.gx, tile.gz, targetLvl, isBridge, rampDir);
    if (!added) return false;
    if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
    this.syncRoads();
    // Rebuild viaducts if this road runs at or BELOW an existing viaduct so piers clear automatically
    if (this.tracks.getNodesAt(tile.gx, tile.gz).some((n) => n.level >= targetLvl)) {
      this.syncRampsAndTracks();
    }
    // Auto-couple level crossing if a flat rail track exists at the same level
    if (!rampDir) {
      this.syncBridgeCrossingsForTile(tile, targetLvl);
    }
    return true;
  }

  public placeRoadBridge(tile: TileData, explicitLevel?: number): boolean {
    if (tile.kind === 'summit') return false;
    const surfLvl = this.getSurfaceLevel(tile);
    let targetLvl: number;
    if (explicitLevel !== undefined) {
      targetLvl = Math.min(6, Math.max(surfLvl, explicitLevel));
    } else if (this.buildLevelLock !== null) {
      targetLvl = Math.max(surfLvl, this.buildLevelLock);
    } else if (tile.kind === 'water') {
      targetLvl = 1;
    } else {
      // Match an adjacent elevated road bridge level if extending one, else +1 above surface
      let adjElev = 0;
      for (const [dx, dz] of [
        [0, -1],
        [0, 1],
        [1, 0],
        [-1, 0],
      ]) {
        for (const n of this.roads.getNodesAt(tile.gx + dx, tile.gz + dz)) {
          if (n.isWater && n.level > surfLvl) adjElev = Math.max(adjElev, n.level);
          if (n.rampDir && n.level + 1 > surfLvl) adjElev = Math.max(adjElev, n.level + 1);
        }
      }
      targetLvl = Math.min(6, adjElev > 0 ? adjElev : surfLvl + 1);
    }
    const added = this.roads.addNode(tile.gx, tile.gz, targetLvl, true, null);
    if (!added) return false;
    if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
    this.syncRoads();
    // Rebuild viaduct/bridge railings & underpass piers cleanly
    if (this.tracks.getNodesAt(tile.gx, tile.gz).some((n) => n.level >= targetLvl)) {
      this.syncRampsAndTracks();
    }
    // Auto-place animated level crossing on bridge-over-bridge crossings!
    this.syncBridgeCrossingsForTile(tile, targetLvl);
    return true;
  }

  public placeRoadRamp(tile: TileData): boolean {
    if (tile.kind === 'summit') return false;
    const surfLvl = this.getSurfaceLevel(tile);
    const targetLvl =
      this.buildLevelLock !== null ? Math.max(surfLvl, this.buildLevelLock) : surfLvl;
    if (targetLvl >= 6) return false;
    const dirs: RoadDir[] = ['N', 'E', 'S', 'W'];
    const rampDir = dirs[this.rampRotStep % 4];
    const added = this.roads.addNode(tile.gx, tile.gz, targetLvl, true, rampDir);
    if (!added) return false;
    if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
    this.syncRoads();
    return true;
  }

  public syncRoads(): void {
    // Keep ground-level roads synchronized with manual/auto terrain ramps
    for (const node of this.roads.getAllNodes()) {
      if (node.isWater) continue;
      const tile = this.tiles[node.gx]?.[node.gz];
      if (!tile || this.getSurfaceLevel(tile) !== node.level) continue;
      if (tile.rampDir) {
        const [dx, dz] = tile.rampDir;
        node.rampDir = dx > 0 ? 'E' : dx < 0 ? 'W' : dz > 0 ? 'S' : 'N';
      } else {
        node.rampDir = null;
      }
    }
    this.roads.rebuild((gx, gz, lvl) => this.tracks.hasNode(gx, gz, lvl));
    this.cars.onNetworkChanged();
  }

  public setCarsEnabled(enabled: boolean): void {
    this.cars.setEnabled(enabled);
  }

  public getCarsEnabled(): boolean {
    return this.cars.isEnabled();
  }

  public toggleCarsEnabled(): boolean {
    const next = !this.cars.isEnabled();
    this.cars.setEnabled(next);
    return next;
  }

  public removeRoadAt(tile: TileData): boolean {
    if (this.tunnelXRayEnabled) {
      if (this.roads.removeNode(tile.gx, tile.gz, this.xrayLevel)) {
        this.syncRoads();
        return true;
      }
      return false;
    }
    if (this.buildLevelLock !== null) {
      if (this.roads.removeNode(tile.gx, tile.gz, this.buildLevelLock)) {
        this.syncRoads();
        return true;
      }
      return false;
    }
    // Auto mode: erase the HIGHEST road node on this tile first (elevated bridges above surface!)
    const nodes = this.roads.getNodesAt(tile.gx, tile.gz);
    if (nodes.length === 0) return false;
    nodes.sort((a, b) => b.level - a.level);
    const removed = this.roads.removeNode(tile.gx, tile.gz, nodes[0].level);
    if (removed) {
      if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
      this.syncRoads();
      if (this.tracks.hasNode(tile.gx, tile.gz, nodes[0].level)) {
        this.syncRampsAndTracks();
      }
    }
    return removed;
  }

  public placeProp(
    tile: TileData,
    type: PropType,
    animate = true,
    explicitRotY?: number,
    explicitOffset?: { ox: number; oz: number },
    clickPoint?: THREE.Vector3 | null,
    explicitLevel?: number,
    explicitVariant?: number,
  ): boolean {
    const surfLvl = this.getSurfaceLevel(tile);
    const hasTrack = this.tracks.hasNode(tile.gx, tile.gz, surfLvl);
    if (type === 'level_crossing') {
      const crossLvl = explicitLevel ?? this.getCrossingLevelForTile(tile);
      const trackNode = this.tracks.getNodeAt(tile.gx, tile.gz, crossLvl);
      const isRampHere =
        this.elevatedBridgeRamps.has(`${tile.gx},${tile.gz},${crossLvl}`) ||
        (crossLvl === surfLvl && tile.rampDir !== null);
      if (!trackNode || trackNode.isTunnel || isRampHere || tile.prop) {
        return false;
      }
      const world = this.gridToWorld(tile.gx, tile.gz);
      const onRoad = this.roads.hasNode(tile.gx, tile.gz, crossLvl);
      const { group, arms, lampMat } = createLevelCrossingMesh(onRoad);
      const isElevated = crossLvl > surfLvl || tile.kind === 'water';
      const yPos = isElevated
        ? 0.36 + (crossLvl - 1) * LEVEL_STEP + 0.025
        : tile.topY + 0.015;
      group.position.set(world.x, yPos, world.z);
      group.rotation.y =
        explicitRotY !== undefined
          ? explicitRotY
          : this.getCrossingRotationForTile(tile, crossLvl);
      const initialScale = animate ? 0.01 : 1;
      group.scale.setScalar(initialScale);
      this.root.add(group);
      tile.prop = {
        type,
        mesh: group,
        spawnAge: animate ? 0 : 0.35,
        phase: (tile.gx * 1.7 + tile.gz * 2.3) % (Math.PI * 2),
        crossingArms: arms,
        crossingLampMat: lampMat,
        crossingAngle: 1.25,
      };
      this.refreshActivePropTile(tile);
      return true;
    }

    if (type === 'waterwheel') {
      if ((tile.kind !== 'water' && !tile.hasStream) || hasTrack || this.roads.hasNode(tile.gx, tile.gz, surfLvl) || tile.prop) {
        return false;
      }
      const world = this.gridToWorld(tile.gx, tile.gz);
      const { group, spinParts, glowMat, lightOffset } = createAnimatedPropMesh('waterwheel');
      group.position.set(world.x, tile.kind === 'water' ? 0.14 : tile.topY - 0.202, world.z);
      group.rotation.y =
        explicitRotY !== undefined ? explicitRotY : this.placementRotStep * (Math.PI / 2);
      const initialScale = animate ? 0.01 : 1;
      group.scale.setScalar(initialScale);
      this.root.add(group);
      tile.prop = {
        type,
        mesh: group,
        spawnAge: animate ? 0 : 0.35,
        phase: (tile.gx * 1.7 + tile.gz * 2.3) % (Math.PI * 2),
        spinParts,
        glowMat,
        lightOffset,
      };
      this.refreshActivePropTile(tile);
      return true;
    }

    if (type === 'windmill') {
      if (tile.kind === 'water' || tile.kind === 'summit' || hasTrack || this.roads.hasNode(tile.gx, tile.gz, surfLvl) || tile.prop) {
        return false;
      }
      const world = this.gridToWorld(tile.gx, tile.gz);
      const { group, spinParts, windowMat } = createAnimatedPropMesh('windmill');
      group.position.set(world.x, tile.topY, world.z);
      group.rotation.y =
        explicitRotY !== undefined ? explicitRotY : this.placementRotStep * (Math.PI / 2);
      const initialScale = animate ? 0.01 : 1;
      group.scale.setScalar(initialScale);
      this.root.add(group);
      tile.prop = {
        type,
        mesh: group,
        spawnAge: animate ? 0 : 0.35,
        phase: (tile.gx * 1.7 + tile.gz * 2.3) % (Math.PI * 2),
        spinParts,
        windowMat,
      };
      this.refreshActivePropTile(tile);
      return true;
    }

    if (type === 'footbridge') {
      if ((tile.kind !== 'water' && !tile.hasStream) || hasTrack || tile.prop) {
        return false;
      }
      const world = this.gridToWorld(tile.gx, tile.gz);
      const { group, glowMat, lightOffset } = createFootbridgeMesh();
      group.position.set(world.x, tile.kind === 'water' ? 0.36 : tile.topY + 0.02, world.z);
      group.rotation.y =
        explicitRotY !== undefined ? explicitRotY : this.placementRotStep * (Math.PI / 2);
      const initialScale = animate ? 0.01 : 1;
      group.scale.setScalar(initialScale);
      this.root.add(group);
      tile.prop = {
        type,
        mesh: group,
        spawnAge: animate ? 0 : 0.35,
        phase: (tile.gx * 1.7 + tile.gz * 2.3) % (Math.PI * 2),
        lightOffset,
        glowMat,
      };
      this.refreshActivePropTile(tile);
      return true;
    }

    // Safety guard: when a fixed build level is locked, keep grounded props on matching terrain
    if (this.buildLevelLock !== null && surfLvl !== this.buildLevelLock) {
      return false;
    }

    const hasRoad = this.roads.hasNode(tile.gx, tile.gz, surfLvl);
    const isSubTile = isSubTilePropType(type);
    const earlySnap =
      isSubTile && (hasTrack || hasRoad)
        ? explicitOffset
          ? { ox: explicitOffset.ox, oz: explicitOffset.oz }
          : this.computeSubTileSnap(type, this.gridToWorld(tile.gx, tile.gz), clickPoint)
        : null;
    const safeSubTileOnPath =
      earlySnap !== null &&
      this.isSubTileClearOnTrackOrRoad(tile, type, earlySnap.ox, earlySnap.oz);
    const isBankProp = Boolean(tile.hasStream) && this.isBankPropType(type);
    if (
      tile.kind === 'water' ||
      tile.kind === 'summit' ||
      ((hasTrack || hasRoad) && !safeSubTileOnPath) ||
      (tile.prop &&
        !(
          (isSubTile && canHostSubTileProps(tile.prop.type)) ||
          (isBankProp && this.isBankPropType(tile.prop.type))
        ))
    ) {
      return false;
    }
    const world = this.gridToWorld(tile.gx, tile.gz);
    const phase = (tile.gx * 1.7 + tile.gz * 2.3) % (Math.PI * 2);
    const initialScale = animate ? 0.01 : 1;
    const initialAge = animate ? 0 : 0.35;

    if (isTreePropType(type)) {
      const clickLocalX = clickPoint ? clickPoint.x - world.x : undefined;
      const clickLocalZ = clickPoint ? clickPoint.z - world.z : undefined;
      const bankAnchor = tile.hasStream
        ? explicitOffset
          ? this.streams.getDryBankAnchor(tile.gx, tile.gz, explicitOffset.ox, explicitOffset.oz)
          : this.streams.getDryBankAnchor(tile.gx, tile.gz, clickLocalX, clickLocalZ)
        : null;
      if (tile.hasStream && !bankAnchor) {
        return false;
      }
      const ox = explicitOffset ? explicitOffset.ox : bankAnchor ? bankAnchor.ox : 0;
      const oz = explicitOffset ? explicitOffset.oz : bankAnchor ? bankAnchor.oz : 0;
      if (bankAnchor && this.hasLampAtOffset(tile, ox, oz)) {
        return false;
      }
      const variant = resolveTreeVariant(type, tile.gx, tile.gz);
      const seed = tile.gx * 7 + tile.gz * 13;
      const mesh = bankAnchor
        ? createSingleBankTreeMesh(variant, seed)
        : createTreeVariantMesh(variant, seed);
      const treeScale = bankAnchor ? (bankAnchor.isWide ? 0.78 : 0.66) : 1;
      mesh.position.set(world.x + ox, tile.topY, world.z + oz);
      mesh.rotation.y =
        explicitRotY !== undefined
          ? explicitRotY
          : this.autoRotateTrees
            ? Math.random() * Math.PI * 2
            : this.placementRotStep * (Math.PI / 2);
      mesh.scale.setScalar(animate ? 0.01 : treeScale);
      if (bankAnchor) mesh.userData.targetScale = treeScale;
      this.root.add(mesh);
      const entry: NonNullable<TileData['prop']> = {
        type,
        mesh,
        spawnAge: initialAge,
        phase,
        offsetX: ox || undefined,
        offsetZ: oz || undefined,
      };
      if (!tile.prop) {
        tile.prop = entry;
      } else {
        if (!tile.extraLamps) tile.extraLamps = [];
        tile.extraLamps.push(entry);
      }
    } else if (type === 'lavender_field') {
      const mesh = createDetailVariantMesh('lavender_field');
      mesh.position.set(world.x, tile.topY, world.z);
      mesh.rotation.y =
        explicitRotY !== undefined ? explicitRotY : this.placementRotStep * (Math.PI / 2);
      mesh.scale.setScalar(initialScale);
      this.root.add(mesh);
      tile.prop = { type, mesh, spawnAge: initialAge, phase };
    } else if (type === 'oasis' && tile.hasStream) {
      // On an existing pond/stream bank, place 1–2 leaning oasis palms on the dry edge!
      const clickLocalX = clickPoint ? clickPoint.x - world.x : undefined;
      const clickLocalZ = clickPoint ? clickPoint.z - world.z : undefined;
      const bankAnchor = explicitOffset
        ? this.streams.getDryBankAnchor(tile.gx, tile.gz, explicitOffset.ox, explicitOffset.oz)
        : this.streams.getDryBankAnchor(tile.gx, tile.gz, clickLocalX, clickLocalZ);
      if (!bankAnchor) return false;
      const ox = explicitOffset ? explicitOffset.ox : bankAnchor.ox;
      const oz = explicitOffset ? explicitOffset.oz : bankAnchor.oz;
      if (this.hasLampAtOffset(tile, ox, oz)) {
        return false;
      }
      const isPair = explicitVariant !== undefined ? explicitVariant === 1 : bankAnchor.isWide;
      const seed = tile.gx * 5 + tile.gz * 11;
      const mesh = createBankPalmMesh(isPair, seed);
      const palmScale = bankAnchor.isWide ? 0.94 : 0.8;
      const rotY =
        explicitRotY !== undefined ? explicitRotY : Math.atan2(bankAnchor.nx, bankAnchor.nz);
      mesh.position.set(world.x + ox, tile.topY, world.z + oz);
      mesh.rotation.y = rotY;
      mesh.scale.setScalar(animate ? 0.01 : palmScale);
      mesh.userData.targetScale = palmScale;
      this.root.add(mesh);
      const entry: NonNullable<TileData['prop']> = {
        type,
        mesh,
        spawnAge: initialAge,
        phase,
        variant: isPair ? 1 : 0,
        offsetX: ox || undefined,
        offsetZ: oz || undefined,
      };
      if (!tile.prop) {
        tile.prop = entry;
      } else {
        if (!tile.extraLamps) tile.extraLamps = [];
        tile.extraLamps.push(entry);
      }
    } else if ((type === 'cactus' || type === 'dry_scrub') && tile.hasStream) {
      // On an existing pond/stream bank, place a compact single cactus or dry scrub on the dry edge
      const clickLocalX = clickPoint ? clickPoint.x - world.x : undefined;
      const clickLocalZ = clickPoint ? clickPoint.z - world.z : undefined;
      const bankAnchor = explicitOffset
        ? this.streams.getDryBankAnchor(tile.gx, tile.gz, explicitOffset.ox, explicitOffset.oz)
        : this.streams.getDryBankAnchor(tile.gx, tile.gz, clickLocalX, clickLocalZ);
      if (!bankAnchor) return false;
      const ox = explicitOffset ? explicitOffset.ox : bankAnchor.ox;
      const oz = explicitOffset ? explicitOffset.oz : bankAnchor.oz;
      if (this.hasLampAtOffset(tile, ox, oz)) {
        return false;
      }
      const seed = tile.gx * 7 + tile.gz * 13;
      const mesh =
        type === 'cactus' ? createBankCactusMesh(seed) : createBankDryScrubMesh(seed);
      const bankScale =
        type === 'cactus'
          ? bankAnchor.isWide
            ? 0.88
            : 0.76
          : bankAnchor.isWide
            ? 0.9
            : 0.76;
      const rotY =
        explicitRotY !== undefined
          ? explicitRotY
          : this.autoRotateTrees
            ? Math.random() * Math.PI * 2
            : this.placementRotStep * (Math.PI / 2);
      mesh.position.set(world.x + ox, tile.topY, world.z + oz);
      mesh.rotation.y = rotY;
      mesh.scale.setScalar(animate ? 0.01 : bankScale);
      mesh.userData.targetScale = bankScale;
      this.root.add(mesh);
      const entry: NonNullable<TileData['prop']> = {
        type,
        mesh,
        spawnAge: initialAge,
        phase,
        offsetX: ox || undefined,
        offsetZ: oz || undefined,
      };
      if (!tile.prop) {
        tile.prop = entry;
      } else {
        if (!tile.extraLamps) tile.extraLamps = [];
        tile.extraLamps.push(entry);
      }
    } else if (isDesertFloraPropType(type)) {
      const rotY =
        explicitRotY !== undefined
          ? explicitRotY
          : type !== 'oasis' && this.autoRotateTrees
            ? Math.random() * Math.PI * 2
            : this.placementRotStep * (Math.PI / 2);
      const partnerTile = type === 'oasis' ? this.canOccupyPartner(tile, rotY) : null;
      if (type === 'oasis' && !partnerTile) {
        return false;
      }
      const variant =
        explicitVariant !== undefined ? explicitVariant : this.desertVariantStep[type];
      const mesh = createDesertFloraMesh(type, variant);
      mesh.position.set(world.x, tile.topY, world.z);
      mesh.rotation.y = rotY;
      mesh.scale.setScalar(initialScale);
      this.root.add(mesh);
      tile.prop = {
        type,
        mesh,
        spawnAge: initialAge,
        phase,
        variant,
        partnerGx: partnerTile?.gx,
        partnerGz: partnerTile?.gz,
      };
      // Advance variation only on user placement so preview & placed piece always match
      if (explicitVariant === undefined) {
        const count = getDesertFloraVariantCount(type);
        this.desertVariantStep[type] = (this.desertVariantStep[type] + 1) % count;
        if (this.structurePreviewKind === type) {
          this.rebuildDesertPreview(type);
        }
      }
      if (partnerTile) {
        const stub = new THREE.Group();
        stub.rotation.y = rotY;
        partnerTile.prop = {
          type,
          mesh: stub,
          spawnAge: 1,
          phase: 0,
          isPartner: true,
          partnerGx: tile.gx,
          partnerGz: tile.gz,
        };
        this.refreshActivePropTile(partnerTile);
      }
    } else if (isLampPropType(type) || isDetailPropType(type)) {
      const clickLocalX = clickPoint ? clickPoint.x - world.x : undefined;
      const clickLocalZ = clickPoint ? clickPoint.z - world.z : undefined;
      const bankAnchor =
        !explicitOffset && tile.hasStream
          ? this.streams.getDryBankAnchor(tile.gx, tile.gz, clickLocalX, clickLocalZ)
          : null;
      if (tile.hasStream && !explicitOffset && !bankAnchor) {
        return false;
      }
      const snap = explicitOffset
        ? { ox: explicitOffset.ox, oz: explicitOffset.oz, autoRotY: undefined }
        : bankAnchor
          ? { ox: bankAnchor.ox, oz: bankAnchor.oz, autoRotY: undefined }
          : this.computeSubTileSnap(type, world, clickPoint);
      const existingEntry = this.getLampEntryAtOffset(tile, snap.ox, snap.oz);
      if (existingEntry) {
        // Clicking directly on an existing lamp of the same type cycles its base (0 -> 1 -> 2 -> 0) in place!
        if (
          explicitOffset === undefined &&
          explicitVariant === undefined &&
          isLampPropType(type) &&
          isLampPropType(existingEntry.type) &&
          resolveLampVariant(existingEntry.type) === resolveLampVariant(type)
        ) {
          const lv = resolveLampVariant(type);
          const count = getLampVariantCount(lv);
          const nextVariant = ((existingEntry.variant ?? 0) + 1) % count;
          const prevPos = existingEntry.mesh.position.clone();
          const prevRotY = existingEntry.mesh.rotation.y;
          this.root.remove(existingEntry.mesh);
          existingEntry.mesh.traverse((obj) => {
            if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
          });
          if (existingEntry.glowMat) existingEntry.glowMat.dispose();
          const { group, lightOffset, glowMat } = createLampVariantMesh(lv, nextVariant);
          group.position.copy(prevPos);
          group.rotation.y = prevRotY;
          group.scale.setScalar(animate ? 0.01 : 1);
          this.root.add(group);
          existingEntry.mesh = group;
          existingEntry.variant = nextVariant;
          existingEntry.lightOffset = lightOffset;
          existingEntry.glowMat = glowMat;
          existingEntry.spawnAge = animate ? 0 : 0.35;
          this.refreshActivePropTile(tile);
          return true;
        }
        return false;
      }
      const rotY =
        explicitRotY !== undefined
          ? explicitRotY
          : snap.autoRotY !== undefined
            ? snap.autoRotY
            : this.lampRotStep * (Math.PI / 4);
      let entry: NonNullable<TileData['prop']>;
      if (isLampPropType(type)) {
        const lv = resolveLampVariant(type);
        const count = getLampVariantCount(lv);
        const variant =
          explicitVariant !== undefined ? explicitVariant : this.lampVariantStep[lv];
        const { group, lightOffset, glowMat } = createLampVariantMesh(lv, variant);
        group.position.set(world.x + snap.ox, tile.topY, world.z + snap.oz);
        group.rotation.y = rotY;
        group.scale.setScalar(initialScale);
        this.root.add(group);
        entry = {
          type,
          mesh: group,
          spawnAge: initialAge,
          phase,
          variant,
          lightOffset,
          glowMat,
          offsetX: snap.ox || undefined,
          offsetZ: snap.oz || undefined,
        };
        // Advance variation only on user placement so preview & placed piece always match
        if (explicitVariant === undefined) {
          this.lampVariantStep[lv] = (this.lampVariantStep[lv] + 1) % count;
          if (this.structurePreviewKind === type) {
            this.rebuildLampPreview(type);
          }
        }
      } else {
        const count = getDetailVariantCount(type);
        const variant =
          count > 1
            ? explicitVariant !== undefined
              ? explicitVariant
              : (this.detailVariantStep[type] ?? 0)
            : undefined;
        const group = createDetailVariantMesh(type, variant ?? 0);
        group.position.set(world.x + snap.ox, tile.topY, world.z + snap.oz);
        group.rotation.y = rotY;
        group.scale.setScalar(initialScale);
        this.root.add(group);
        entry = {
          type,
          mesh: group,
          spawnAge: initialAge,
          phase,
          variant,
          offsetX: snap.ox || undefined,
          offsetZ: snap.oz || undefined,
        };
        // Advance variation only on user placement so preview & placed piece always match
        if (count > 1 && explicitVariant === undefined) {
          this.detailVariantStep[type] = ((this.detailVariantStep[type] ?? 0) + 1) % count;
          if (this.structurePreviewKind === type) {
            this.rebuildDetailPreview(type);
          }
        }
      }
      if (!tile.prop) {
        tile.prop = entry;
      } else {
        if (!tile.extraLamps) tile.extraLamps = [];
        tile.extraLamps.push(entry);
        if (tile.prop.type === 'lavender_field') {
          this.refreshLavenderFit(tile);
        }
      }
    } else {
      const rotY =
        explicitRotY !== undefined ? explicitRotY : this.placementRotStep * (Math.PI / 2);
      const partnerTile = isTwoTileStationType(type) ? this.canOccupyPartner(tile, rotY) : null;
      if (isTwoTileStationType(type) && !partnerTile) {
        return false;
      }

      const { group, windowMat, passengers, smokePuffs } = createStationMesh(type);
      group.position.set(world.x, tile.topY, world.z);
      group.rotation.y = rotY;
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
        partnerGx: partnerTile?.gx,
        partnerGz: partnerTile?.gz,
      };
      if (partnerTile) {
        const stub = new THREE.Group();
        stub.rotation.y = rotY;
        partnerTile.prop = {
          type,
          mesh: stub,
          spawnAge: 1,
          phase: 0,
          isPartner: true,
          partnerGx: tile.gx,
          partnerGz: tile.gz,
        };
        this.refreshActivePropTile(partnerTile);
      }
    }
    this.refreshActivePropTile(tile);
    return true;
  }

  private refreshActivePropTile(tile: TileData): void {
    if (tile.prop || (tile.extraLamps && tile.extraLamps.length > 0)) {
      this.activePropTiles.add(tile);
    } else {
      this.activePropTiles.delete(tile);
    }
  }

  private clearPropWithPartner(tile: TileData): void {
    const prop = tile.prop;
    if (!prop) return;
    const anchorTile =
      prop.isPartner && prop.partnerGx !== undefined && prop.partnerGz !== undefined
        ? this.tiles[prop.partnerGx]?.[prop.partnerGz]
        : tile;
    if (anchorTile?.prop && !anchorTile.prop.isPartner) {
      const ap = anchorTile.prop;
      ap.mesh.traverse((obj) => {
        if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
      });
      this.root.remove(ap.mesh);
      if (ap.partnerGx !== undefined && ap.partnerGz !== undefined) {
        const pTile = this.tiles[ap.partnerGx]?.[ap.partnerGz];
        if (pTile?.prop?.isPartner) {
          pTile.prop = undefined;
          this.refreshActivePropTile(pTile);
        }
      }
      anchorTile.prop = undefined;
      this.refreshActivePropTile(anchorTile);
    }
    tile.prop = undefined;
    this.refreshActivePropTile(tile);
  }

  private refreshLavenderFit(tile: TileData): void {
    const prop = tile.prop;
    if (!prop || prop.type !== 'lavender_field') return;
    const world = this.gridToWorld(tile.gx, tile.gz);
    const mesh = prop.mesh;

    // Collect which of the 4 world edges of this tile have a fence/corner/gate
    let wNegX = false;
    let wPosX = false;
    let wNegZ = false;
    let wPosZ = false;
    for (const extra of tile.extraLamps ?? []) {
      if (!isDetailPropType(extra.type) || !isFenceVariant(extra.type)) continue;
      const ox = extra.offsetX ?? 0;
      const oz = extra.offsetZ ?? 0;
      if (ox < -0.2) wNegX = true;
      if (ox > 0.2) wPosX = true;
      if (oz < -0.2) wNegZ = true;
      if (oz > 0.2) wPosZ = true;
    }

    // Rotate fenced world edges into the lavender mesh's local space (rows run along local Z)
    const rotY = mesh.rotation.y;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    let lNegX = false;
    let lPosX = false;
    let lNegZ = false;
    let lPosZ = false;
    const markWorldEdge = (nx: number, nz: number) => {
      const lx = nx * cos - nz * sin;
      const lz = nx * sin + nz * cos;
      if (lx < -0.5) lNegX = true;
      else if (lx > 0.5) lPosX = true;
      else if (lz < -0.5) lNegZ = true;
      else if (lz > 0.5) lPosZ = true;
    };
    if (wNegX) markWorldEdge(-1, 0);
    if (wPosX) markWorldEdge(1, 0);
    if (wNegZ) markWorldEdge(0, -1);
    if (wPosZ) markWorldEdge(0, 1);

    // Inset ONLY fenced sides so unfenced sides remain 100% seamless across adjacent tiles
    const insetZ = 0.14;
    const insetX = 0.10;
    const minX = -0.5 + (lNegX ? insetX : 0);
    const maxX = 0.5 - (lPosX ? insetX : 0);
    const minZ = -0.5 + (lNegZ ? insetZ : 0);
    const maxZ = 0.5 - (lPosZ ? insetZ : 0);

    const fitScaleX = Math.max(0.5, maxX - minX);
    const fitScaleZ = Math.max(0.5, maxZ - minZ);
    const localCenterX = (minX + maxX) * 0.5;
    const localCenterZ = (minZ + maxZ) * 0.5;

    // Convert local center shift back into world space
    const shiftWorldX = localCenterX * cos + localCenterZ * sin;
    const shiftWorldZ = -localCenterX * sin + localCenterZ * cos;

    mesh.userData.fitScaleX = fitScaleX;
    mesh.userData.fitScaleZ = fitScaleZ;
    mesh.position.set(world.x + shiftWorldX, tile.topY, world.z + shiftWorldZ);
    if (prop.spawnAge >= 0.35) {
      mesh.scale.set(fitScaleX, 1, fitScaleZ);
    }
  }

  private removeClosestLamp(tile: TileData, clickPoint?: THREE.Vector3 | null): boolean {
    const lamps = this.getTileLamps(tile);
    if (lamps.length === 0) return false;
    let target = lamps[lamps.length - 1];
    if (clickPoint && lamps.length > 1) {
      let bestDistSq = Infinity;
      for (const lamp of lamps) {
        const dx = lamp.mesh.position.x - clickPoint.x;
        const dz = lamp.mesh.position.z - clickPoint.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          target = lamp;
        }
      }
    }
    target.mesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
    });
    this.root.remove(target.mesh);
    if (tile.prop === target) {
      tile.prop = tile.extraLamps?.shift();
      if (tile.extraLamps && tile.extraLamps.length === 0) {
        tile.extraLamps = undefined;
      }
    } else if (tile.extraLamps) {
      tile.extraLamps = tile.extraLamps.filter((l) => l !== target);
      if (tile.extraLamps.length === 0) tile.extraLamps = undefined;
    }
    if (tile.prop?.type === 'lavender_field') {
      this.refreshLavenderFit(tile);
    }
    this.refreshActivePropTile(tile);
    return true;
  }

  public removeProp(
    tile: TileData,
    clickPoint?: THREE.Vector3 | null,
    ray?: THREE.Ray | null,
  ): boolean {
    if (this.tunnelXRayEnabled) {
      // In X-Ray mode: clicking near an open exterior tunnel portal removes ONLY that portal,
      // keeping the underground track inside the mountain intact.
      const xNode = this.tracks.getNodeAt(tile.gx, tile.gz, this.xrayLevel);
      if (xNode?.isTunnel && clickPoint && xNode.tunnelOpenDirs && xNode.tunnelOpenDirs.size > 0) {
        const lowerCandidates = this.getTunnelLowerCandidates(tile, this.xrayLevel);
        const openCandidates = lowerCandidates.filter((d) => xNode.tunnelOpenDirs!.has(d.key));
        if (openCandidates.length > 0) {
          const world = this.gridToWorld(tile.gx, tile.gz);
          const chosen = this.pickClosestDir(openCandidates, world, clickPoint);
          const lx = clickPoint.x - world.x;
          const lz = clickPoint.z - world.z;
          if (lx * chosen.dx + lz * chosen.dz >= 0.16) {
            if (this.tracks.closeTunnelDir(tile.gx, tile.gz, this.xrayLevel, chosen.key)) {
              this.syncRampsAndTracks();
    this.syncRoads();
    this.refreshWaterTileCoords();
              return true;
            }
          }
        }
      }
      // Otherwise remove the track node or prop on the selected X-Ray level
      if (this.tracks.removeNode(tile.gx, tile.gz, this.xrayLevel, false)) {
        this.syncRampsAndTracks();
        this.syncRoads();
        this.refreshWaterTileCoords();
        return true;
      }
      if (this.roads.removeNode(tile.gx, tile.gz, this.xrayLevel)) {
        this.syncRoads();
        return true;
      }
      if (tile.prop && this.getSurfaceLevel(tile) === this.xrayLevel) {
        if (isSubTilePropType(tile.prop.type) || (tile.extraLamps && tile.extraLamps.length > 0)) {
          return this.removeClosestLamp(tile, clickPoint);
        }
        this.clearPropWithPartner(tile);
        return true;
      }
      return false;
    }

    // If the user explicitly locked a build level (0..+5), erase ONLY on that level!
    if (this.buildLevelLock !== null) {
      if (this.tracks.removeNode(tile.gx, tile.gz, this.buildLevelLock, false)) {
        this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${this.buildLevelLock}`);
        this.syncRampsAndTracks();
        this.syncRoads();
        this.refreshWaterTileCoords();
        return true;
      }
      if (this.roads.removeNode(tile.gx, tile.gz, this.buildLevelLock)) {
        this.syncRoads();
        return true;
      }
      if (tile.prop && this.getSurfaceLevel(tile) === this.buildLevelLock) {
        if (isSubTilePropType(tile.prop.type) || (tile.extraLamps && tile.extraLamps.length > 0)) {
          return this.removeClosestLamp(tile, clickPoint);
        }
        this.clearPropWithPartner(tile);
        return true;
      }
      return false;
    }

    // Smart ray-aware Auto erase:
    // If the mouse ray actually hits an elevated rail/road bridge deck closer to the camera
    // than the terrain tile behind it, erase ONLY that exact bridge deck.
    // Otherwise (mouse aimed UNDER the bridge at the ground track/road/prop), erase the surface layer first!
    const surfLvl = this.getSurfaceLevel(tile);
    if (ray && Math.abs(ray.direction.y) > 0.01) {
      const maxT = clickPoint
        ? clickPoint.clone().sub(ray.origin).dot(ray.direction)
        : Infinity;
      let bestHit: { kind: 'track' | 'road'; gx: number; gz: number; level: number; t: number } | null = null;
      const hitPt = new THREE.Vector3();
      const testDeck = (
        kind: 'track' | 'road',
        gx: number,
        gz: number,
        level: number,
        isRamp: boolean,
      ) => {
        const tData = this.tiles[gx]?.[gz];
        if (!tData || level <= this.getSurfaceLevel(tData)) return;
        const deckY = 0.36 + (level - 1) * LEVEL_STEP + (isRamp ? LEVEL_STEP * 0.45 : 0.03);
        const t = (deckY - ray.origin.y) / ray.direction.y;
        if (t <= 0 || t >= maxT) return;
        // Strictly prefer the deck visually closest to the camera; use higher level only to break ties
        if (bestHit && t > bestHit.t + 0.01) return;
        if (bestHit && Math.abs(t - bestHit.t) <= 0.01 && level <= bestHit.level) return;
        hitPt.copy(ray.origin).addScaledVector(ray.direction, t);
        const w = this.gridToWorld(gx, gz);
        if (Math.abs(hitPt.x - w.x) <= 0.46 && Math.abs(hitPt.z - w.z) <= 0.46) {
          bestHit = { kind, gx, gz, level, t };
        }
      };

      for (const n of this.tracks.getAllNodes()) {
        if (n.isTunnel || !n.isWater) continue;
        const isRamp = this.elevatedBridgeRamps.has(`${n.gx},${n.gz},${n.level}`);
        testDeck('track', n.gx, n.gz, n.level, isRamp);
      }
      for (const n of this.roads.getAllNodes()) {
        if (!n.isWater && !n.rampDir) continue;
        testDeck('road', n.gx, n.gz, n.level, n.rampDir !== null);
      }

      if (bestHit) {
        const hit = bestHit as { kind: 'track' | 'road'; gx: number; gz: number; level: number };
        if (hit.kind === 'track') {
          if (this.tracks.removeNode(hit.gx, hit.gz, hit.level, false)) {
            this.elevatedBridgeRamps.delete(`${hit.gx},${hit.gz},${hit.level}`);
            this.syncRampsAndTracks();
            this.syncRoads();
            this.refreshWaterTileCoords();
            return true;
          }
        } else if (this.roads.removeNode(hit.gx, hit.gz, hit.level)) {
          this.syncRoads();
          if (this.tracks.getNodesAt(hit.gx, hit.gz).some((n) => n.level >= hit.level)) {
            this.syncRampsAndTracks();
          }
          return true;
        }
      }
    }

    // Surface mode: remove prop on top (closest lamp/detail if multiple)
    if (tile.prop) {
      if (isSubTilePropType(tile.prop.type) || (tile.extraLamps && tile.extraLamps.length > 0)) {
        return this.removeClosestLamp(tile, clickPoint);
      }
      this.clearPropWithPartner(tile);
      return true;
    }

    // When ray-aware erase missed every elevated deck, remove SURFACE road/track BEFORE falling back to elevated!
    if (ray && this.roads.removeNode(tile.gx, tile.gz, surfLvl)) {
      if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
      this.syncRoads();
      if (this.tracks.getNodesAt(tile.gx, tile.gz).some((n) => n.level >= surfLvl)) {
        this.syncRampsAndTracks();
      }
      return true;
    }

    if (ray && this.tracks.removeNode(tile.gx, tile.gz, surfLvl, false)) {
      this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${surfLvl}`);
      if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
      this.syncRampsAndTracks();
      this.syncRoads();
      this.refreshWaterTileCoords();
      return true;
    }

    if (this.removeRoadAt(tile)) {
      return true;
    }

    // Fallback: remove elevated bridges above surface first, then surface track
    const elevatedBridges = this.tracks
      .getNodesAt(tile.gx, tile.gz)
      .filter((n) => n.isWater && !n.isTunnel && n.level > surfLvl)
      .sort((a, b) => b.level - a.level);
    if (elevatedBridges.length > 0) {
      const topLvl = elevatedBridges[0].level;
      if (this.tracks.removeNode(tile.gx, tile.gz, topLvl, false)) {
        this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${topLvl}`);
        this.syncRampsAndTracks();
        this.syncRoads();
        this.refreshWaterTileCoords();
        return true;
      }
    }

    if (this.tracks.removeNode(tile.gx, tile.gz, surfLvl, false)) {
      this.elevatedBridgeRamps.delete(`${tile.gx},${tile.gz},${surfLvl}`);
      if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
      this.syncRampsAndTracks();
      this.syncRoads();
      this.refreshWaterTileCoords();
      return true;
    }

    if (tile.hasStream) {
      tile.hasStream = false;
      tile.streamVariant = undefined;
      this.terrainInstancesDirty = true;
      this.streams.rebuild(this.tiles, this.gridSize);
      return true;
    }

    return false;
  }

  public toggleTrainPause(): boolean {
    const next = !this.train.isPaused();
    this.train.setPaused(next);
    return next;
  }

  public setTrainSpeedMultiplier(mult: number): void {
    this.train.setSpeedMultiplier(mult);
  }

  public blowWhistle(): void {
    this.train.triggerWhistleSteam();
  }

  public getTrainStyle() {
    return this.train.getTrainStyle();
  }

  public getTrainSpeedRatio(): number {
    return this.train.getSpeedRatio();
  }

  public setTrainStyle(style: 'steam' | 'shinkansen', silent = false): void {
    this.train.setTrainStyle(style, silent);
  }

  public toggleTrainStyle() {
    const next = this.train.getTrainStyle() === 'steam' ? 'shinkansen' : 'steam';
    this.train.setTrainStyle(next);
    return next;
  }

  public getTrainCinematicState() {
    return this.train.getCinematicState();
  }

  public getCarCinematicState() {
    return this.cars.getCinematicState();
  }

  public cycleFollowCar(): number {
    return this.cars.cycleFollowCar();
  }

  public setFollowedCarHidden(hidden: boolean): void {
    this.cars.setCarHidden(hidden);
  }

  public setLeadCarHidden(hidden: boolean): void {
    this.train.setLeadCarHidden(hidden);
  }

  public setPortalBadgesVisible(visible: boolean): void {
    this.tracks.setPortalBadgesVisible(visible);
  }

  public getGridSize(): number {
    return this.gridSize;
  }

  public getCurrentSeed(): string {
    return this.currentSeed;
  }

  public getTheme(): MapTheme {
    return this.currentTheme;
  }

  public setTheme(theme: MapTheme): void {
    this.currentTheme = theme;
    const isDesert = theme === 'desert';
    this.grassLightMat.color.setHex(isDesert ? 0xe5c78a : 0x8ab86d);
    this.grassDarkMat.color.setHex(isDesert ? 0xdab97a : 0x7fae63);
    this.hillMat.color.setHex(isDesert ? 0xd6a465 : 0x95c275);
    this.mountainMat.color.setHex(isDesert ? 0xc47e52 : 0x85a873);
    this.highlandMat.color.setHex(isDesert ? 0x9c9286 : 0x7e8a7e);
    this.alpineMat.color.setHex(isDesert ? 0x878079 : 0x74767a);
    this.peakMat.color.setHex(isDesert ? 0x75706b : 0x696c72);
    this.snowMat.color.setHex(isDesert ? 0xcfc7bc : 0xf4f8fc);
    this.riverbedMat.color.setHex(isDesert ? 0xb59564 : 0x9b8a72);
    if (this.waterMesh) {
      (this.waterMesh.material as THREE.MeshStandardMaterial).color.setHex(
        isDesert ? 0x46b0b0 : 0x67b6c9,
      );
    }
    const baseChildren = this.baseGroup.children;
    if (baseChildren[0] instanceof THREE.Mesh) {
      (baseChildren[0].material as THREE.MeshStandardMaterial).color.setHex(
        isDesert ? 0x96613e : 0x7a5743,
      );
    }
    if (baseChildren[1] instanceof THREE.Mesh) {
      (baseChildren[1].material as THREE.MeshStandardMaterial).color.setHex(
        isDesert ? 0x69422a : 0x5d4132,
      );
    }
    this.streams.setTheme(theme);
    this.streams.rebuild(this.tiles, this.gridSize);
  }

  public setPortalAtTile(tile: TileData, label: string): 'set' | 'removed' | 'invalid' {
    const activeLvl = this.tunnelXRayEnabled ? this.xrayLevel : this.getSurfaceLevel(tile);
    const node = this.tracks.getNodeAt(tile.gx, tile.gz, activeLvl);
    if (!node) return 'invalid';
    const edgeDir = this.tracks.getEdgeDir(node);
    if (!edgeDir) return 'invalid';
    if (node.portalLabel === label) {
      this.tracks.setPortalLabel(tile.gx, tile.gz, activeLvl, undefined);
      return 'removed';
    }
    this.tracks.setPortalLabel(tile.gx, tile.gz, activeLvl, label);
    return 'set';
  }

  private clearBoardObjects(): void {
    for (const row of this.tiles) {
      if (!row) continue;
      for (const tile of row) {
        if (tile.prop) {
          tile.prop.mesh.traverse((obj) => {
            if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
          });
          this.root.remove(tile.prop.mesh);
          tile.prop = undefined;
        }
        if (tile.extraLamps) {
          for (const lamp of tile.extraLamps) {
            lamp.mesh.traverse((obj) => {
              if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
            });
            this.root.remove(lamp.mesh);
          }
          tile.extraLamps = undefined;
        }
        if (tile.snowCap) {
          tile.snowCap.geometry.dispose();
          this.root.remove(tile.snowCap);
          tile.snowCap = undefined;
        }
        if (tile.mesh) {
          tile.mesh.geometry.dispose();
          this.root.remove(tile.mesh);
          tile.mesh = null;
        }
      }
    }
    this.disposeTerrainInstancedMeshes();
    this.activePropTiles.clear();
    this.tiles.length = 0;
    this.tileMeshes.length = 0;
    this.raycastTargets.length = 0;
    this.elevatedBridgeRamps.clear();
    if (this.waterMesh) {
      this.waterMesh.geometry.dispose();
      (this.waterMesh.material as THREE.Material).dispose();
      this.root.remove(this.waterMesh);
    }
    while (this.baseGroup.children.length > 0) {
      const child = this.baseGroup.children[0];
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
      this.baseGroup.remove(child);
    }
  }

  private createTunnelGridHelper(size: number): THREE.GridHelper {
    const helper = new THREE.GridHelper(size, size, 0xfff4d6, 0xfff4d6);
    helper.position.y = 0.365 + (this.xrayLevel - 1) * LEVEL_STEP;
    const gridMats = Array.isArray(helper.material) ? helper.material : [helper.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.28;
      m.depthWrite = false;
    }
    helper.visible = this.tunnelXRayEnabled || this.buildLevelLock !== null;
    return helper;
  }

  private rebuildBoardForSize(size: number, withStarterTerrain: boolean): void {
    this.clearBoardObjects();
    this.gridSize = size;
    this.half = (size * TILE_SIZE) / 2;
    this.tracks.setGridSize(size);
    this.roads.setGridSize(size);
    this.buildTabletopBase();
    this.buildTerrain(withStarterTerrain);
    // Recreate X-Ray grid with exact tile divisions (16, 20 or 24) instead of stretching 16 lines
    this.root.remove(this.tunnelGridHelper);
    this.tunnelGridHelper.geometry.dispose();
    const oldMats = Array.isArray(this.tunnelGridHelper.material)
      ? this.tunnelGridHelper.material
      : [this.tunnelGridHelper.material];
    for (const m of oldMats) m.dispose();
    this.tunnelGridHelper = this.createTunnelGridHelper(size);
    this.root.add(this.tunnelGridHelper);
  }

  public createNewMap(
    size: 16 | 20 | 24,
    mode: 'empty' | 'starter' | 'generative',
    seed?: string,
    theme?: MapTheme,
  ): void {
    if (theme) {
      this.currentTheme = theme;
    }
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.pendingBatchSnapshot = null;
    this.tracks.clearAll();
    this.roads.clear();
    this.streams.clearMeshes();
    this.cars.onNetworkChanged();
    if (mode === 'generative') {
      const usedSeed = (seed?.trim() || 'vale-cozy');
      this.currentSeed = usedSeed;
      this.rebuildBoardForSize(size, false);
      const gen = generateProceduralMap(size, usedSeed, this.currentTheme);
      for (let x = 0; x < size; x++) {
        for (let z = 0; z < size; z++) {
          this.applyTileKind(this.tiles[x][z], gen.terrain[x][z]);
        }
      }
      // Second pass so adjacent snow summit tiles form seamless continuous ridges
      for (let x = 0; x < size; x++) {
        for (let z = 0; z < size; z++) {
          if (this.tiles[x][z].kind === 'summit') {
            this.syncSnowCap(this.tiles[x][z]);
          }
        }
      }
      for (const p of gen.props) {
        const tile = this.tiles[p.gx]?.[p.gz];
        if (tile) {
          this.placeProp(
            tile,
            p.type,
            false,
            p.rotY,
            p.offsetX !== undefined || p.offsetZ !== undefined
              ? { ox: p.offsetX ?? 0, oz: p.offsetZ ?? 0 }
              : undefined,
          );
        }
      }
      this.train.reset();
    } else if (mode === 'starter') {
      this.currentSeed = '';
      this.rebuildBoardForSize(size, true);
      this.buildStarterTracks();
      this.buildStarterProps();
    } else {
      this.currentSeed = '';
      this.rebuildBoardForSize(size, false);
      this.train.reset();
    }
    this.setTunnelXRay(this.tunnelXRayEnabled, this.xrayLevel);
    this.setTheme(this.currentTheme);
    this.refreshWaterTileCoords();
  }

  public getGroundHeightAt(x: number, z: number): number {
    const gx = Math.floor((x + this.half) / TILE_SIZE);
    const gz = Math.floor((z + this.half) / TILE_SIZE);
    const tile = this.tiles[gx]?.[gz];
    if (!tile) {
      return 0.2;
    }
    const base = tile.rampDir ? Math.max(tile.topY, tile.rampHighY) : tile.topY;
    return tile.kind === 'summit' ? base + 0.32 : base;
  }

  public setTrainHeadlamp(enabled: boolean): void {
    this.train.setHeadlampEnabled(enabled);
  }

  public moveTrainToTile(tile: TileData): boolean {
    const activeLvl = this.tunnelXRayEnabled ? this.xrayLevel : this.getSurfaceLevel(tile);
    let node = this.tracks.getNodeAt(tile.gx, tile.gz, activeLvl);
    if (!node) {
      const nodes = this.tracks.getNodesAt(tile.gx, tile.gz);
      if (nodes.length === 0) return false;
      node = nodes.sort((a, b) => b.level - a.level)[0];
    }
    return this.train.moveToNode(this.tracks, node);
  }

  public trySpawnTrainOnCompletedLoop(): boolean {
    if (this.train.hasActiveStart()) return false;
    const loopNode = this.tracks.findLoopStartNode(4);
    if (!loopNode) return false;
    const spawned = this.train.moveToNode(this.tracks, loopNode);
    if (spawned) {
      this.train.triggerWhistleSteam();
    }
    return spawned;
  }

  public rotatePlacement(): number {
    this.placementRotStep = (this.placementRotStep + 1) % 4;
    return this.placementRotStep;
  }

  public setAutoRotateTrees(enabled: boolean): void {
    this.autoRotateTrees = enabled;
  }

  public hasAdjacentStation(
    gx: number,
    gz: number,
    level: number,
    moveDx = 0,
    moveDz = 0,
  ): boolean {
    for (const d of TRACK_DIRS) {
      const nb = this.tiles[gx + d.dx]?.[gz + d.dz];
      if (!nb || this.getSurfaceLevel(nb) !== level) continue;
      const prop = nb.prop;
      if (!prop || !isTwoTileStationType(prop.type)) {
        continue;
      }
      // Only stop when the train is in front of the station's platform (+Z local axis)
      const yaw = prop.mesh.rotation.y;
      const frontDx = Math.round(Math.sin(yaw));
      const frontDz = Math.round(Math.cos(yaw));
      if (nb.gx + frontDx !== gx || nb.gz + frontDz !== gz) {
        continue;
      }
      // For 2-tile stations, stop only on the 2nd tile along the train's direction of travel
      if (
        isTwoTileStationType(prop.type) &&
        prop.partnerGx !== undefined &&
        prop.partnerGz !== undefined &&
        (moveDx !== 0 || moveDz !== 0)
      ) {
        const toPartnerX = prop.partnerGx - nb.gx;
        const toPartnerZ = prop.partnerGz - nb.gz;
        if (toPartnerX * moveDx + toPartnerZ * moveDz > 0) {
          continue; // Other half is still ahead -> wait for the 2nd tile
        }
      }
      return true;
    }
    return false;
  }

  public beginEditBatch(): void {
    if (!this.pendingBatchSnapshot) {
      this.pendingBatchSnapshot = JSON.stringify(this.captureSnapshot());
    }
  }

  public commitEditBatch(changed: boolean): void {
    if (changed && this.pendingBatchSnapshot) {
      const current = JSON.stringify(this.captureSnapshot());
      if (current !== this.pendingBatchSnapshot) {
        this.undoStack.push(this.pendingBatchSnapshot);
        if (this.undoStack.length > DioramaScene.MAX_UNDO_HISTORY) {
          this.undoStack.shift();
        }
        this.redoStack.length = 0;
      }
    }
    this.pendingBatchSnapshot = null;
  }

  public undo(): boolean {
    const raw = this.undoStack.pop();
    if (!raw) return false;
    this.redoStack.push(JSON.stringify(this.captureSnapshot()));
    if (this.redoStack.length > DioramaScene.MAX_UNDO_HISTORY) {
      this.redoStack.shift();
    }
    this.restoreSnapshot(JSON.parse(raw) as WorldSnapshot);
    return true;
  }

  public redo(): boolean {
    const raw = this.redoStack.pop();
    if (!raw) return false;
    this.undoStack.push(JSON.stringify(this.captureSnapshot()));
    if (this.undoStack.length > DioramaScene.MAX_UNDO_HISTORY) {
      this.undoStack.shift();
    }
    this.restoreSnapshot(JSON.parse(raw) as WorldSnapshot);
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

    let roads = 0;
    let roadBridges = 0;
    for (const rNode of this.roads.getAllNodes()) {
      roads++;
      if (rNode.isWater) roadBridges++;
    }

    let streams = 0;
    let trees = 0;
    let lanterns = 0;
    let cottages = 0;
    let lavender = 0;
    let footbridges = 0;
    let windmills = 0;
    let waterwheels = 0;
    let details = 0;
    let desertFlora = 0;
    let desertStructures = 0;
    let oasis = 0;
    const stations = {
      tea_house: false,
      bakery: false,
      greenhouse: false,
      observatory: false,
      train_station: false,
    };

    const countEntry = (t: PropType) => {
      if (isTreePropType(t)) trees++;
      else if (t === 'oasis') oasis++;
      else if (t === 'cactus' || t === 'dry_scrub') desertFlora++;
      else if (t === 'windmill') windmills++;
      else if (t === 'waterwheel') waterwheels++;
      else if (isLampPropType(t)) lanterns++;
      else if (t === 'lavender_field') lavender++;
      else if (t === 'footbridge') footbridges++;
      else if (isDetailPropType(t)) details++;
      else if (t === 'cottage') cottages++;
      else if (t === 'adobe_house') desertStructures++;
      else if (t === 'tea_house') stations.tea_house = true;
      else if (t === 'oasis_tent') {
        stations.tea_house = true;
        desertStructures++;
      } else if (t === 'bakery') stations.bakery = true;
      else if (t === 'spice_market') {
        stations.bakery = true;
        desertStructures++;
      } else if (t === 'greenhouse') stations.greenhouse = true;
      else if (t === 'observatory') stations.observatory = true;
      else if (t === 'wind_tower') {
        stations.observatory = true;
        desertStructures++;
      } else if (t === 'train_station') stations.train_station = true;
      else if (t === 'sandstone_station') {
        stations.train_station = true;
        desertStructures++;
      }
    };

    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
        const tile = this.tiles[x][z];
        if (tile.hasStream && tile.kind !== 'water') {
          streams++;
        }
        const p = tile.prop;
        if (p && !p.isPartner) {
          countEntry(p.type);
        }
        if (tile.extraLamps) {
          for (const extra of tile.extraLamps) {
            countEntry(extra.type);
          }
        }
      }
    }

    return {
      tracks,
      bridges,
      roads,
      roadBridges,
      streams,
      trees,
      lanterns,
      cottages,
      lavender,
      footbridges,
      windmills,
      waterwheels,
      details,
      desertFlora,
      desertStructures,
      oasis,
      carsActive: this.cars.getActiveCarCount() > 0,
      stations,
      isTwilight,
    };
  }

  public getStreamVariantLabel(tile: TileData): string {
    const idx = ((tile.streamVariant ?? 0) % STREAM_VARIANT_LABELS.length + STREAM_VARIANT_LABELS.length) % STREAM_VARIANT_LABELS.length;
    return STREAM_VARIANT_LABELS[idx];
  }

  public paintStream(
    tile: TileData,
    isClick = false,
  ): 'placed' | 'cycled' | 'exists' | 'blocked_tunnel' | 'invalid' {
    if (tile.kind === 'water' || tile.kind === 'summit') return 'invalid';
    if (tile.hasStream) {
      // Toggle Normal <-> Margem Larga only on flat level-0 lagoon tiles (keeps mountain streams crisp & straight!)
      if (isClick && !tile.rampDir && tile.kind === 'grass') {
        tile.streamVariant = ((tile.streamVariant ?? 0) + 1) % STREAM_VARIANT_LABELS.length;
        this.streams.rebuild(this.tiles, this.gridSize);
        return 'cycled';
      }
      return 'exists';
    }
    if (tile.prop && tile.prop.type !== 'footbridge' && tile.prop.type !== 'waterwheel') {
      return 'invalid';
    }
    // Block streams above any underground tunnel!
    for (const node of this.tracks.getNodesAt(tile.gx, tile.gz)) {
      if (node.isTunnel) return 'blocked_tunnel';
    }
    tile.hasStream = true;
    tile.streamVariant = 0;
    this.terrainInstancesDirty = true;
    if (tile.rampDir) {
      this.applyTileRamp(tile, tile.rampDir, tile.rampHighY);
    }
    const surfLvl = this.getSurfaceLevel(tile);
    const trackNode = this.tracks.getNodeAt(tile.gx, tile.gz, surfLvl);
    if (trackNode && !trackNode.isTunnel) {
      trackNode.isWater = true;
      trackNode.worldPos.y = tile.topY + 0.075;
    }
    const roadNode = this.roads.getNode(tile.gx, tile.gz, surfLvl);
    if (roadNode && !roadNode.rampDir) {
      roadNode.isWater = true;
    }
    this.streams.rebuild(this.tiles, this.gridSize);
    this.syncRampsAndTracks();
    this.syncRoads();
    return 'placed';
  }

  public paintTerrainKind(tile: TileData, target: 'water' | 'grass'): boolean {
    if (tile.prop) return false;
    if (target === 'water') {
      // Water brush ONLY lowers level-0 grass tiles (never cuts hills/mountains/peaks)
      if (tile.kind !== 'grass') return false;
      tile.hasStream = false;
      tile.streamVariant = undefined;
      const ok = this.sculptTerrain(tile, -1);
      if (ok) this.streams.rebuild(this.tiles, this.gridSize);
      return ok;
    }
    // Grass brush turns water (or any clear elevation without tunnels) into level-0 grass
    if (tile.kind === 'grass' && !tile.hasStream) return false;
    if (tile.kind === 'grass' && tile.hasStream) {
      tile.hasStream = false;
      tile.streamVariant = undefined;
      this.terrainInstancesDirty = true;
      if (tile.rampDir) {
        this.applyTileRamp(tile, tile.rampDir, tile.rampHighY);
      }
      const tr = this.tracks.getNodeAt(tile.gx, tile.gz, 1);
      if (tr && !tr.isTunnel) {
        tr.isWater = false;
        tr.worldPos.y = tile.topY + 0.025;
      }
      const rd = this.roads.getNode(tile.gx, tile.gz, 1);
      if (rd && !rd.rampDir) rd.isWater = false;
      this.streams.rebuild(this.tiles, this.gridSize);
      this.syncRampsAndTracks();
      this.syncRoads();
      return true;
    }
    if (tile.kind === 'water') {
      return this.sculptTerrain(tile, 1);
    }
    for (const node of this.tracks.getNodesAt(tile.gx, tile.gz)) {
      if (node.isTunnel && node.level >= 1) {
        return false;
      }
    }
    tile.hasStream = false;
    tile.streamVariant = undefined;
    const oldSurfaceLvl = this.getSurfaceLevel(tile);
    const surfaceNode = this.tracks.getNodeAt(tile.gx, tile.gz, oldSurfaceLvl);
    const surfaceRoad = this.roads.getNode(tile.gx, tile.gz, oldSurfaceLvl);
    this.applyTileKind(tile, 'grass');
    if (surfaceNode && oldSurfaceLvl !== 1) {
      this.tracks.moveNodeLevel(tile.gx, tile.gz, oldSurfaceLvl, 1, false);
      this.train.relocateNodeLevel(tile.gx, tile.gz, oldSurfaceLvl, 1);
    }
    if (surfaceRoad && oldSurfaceLvl !== 1) {
      this.roads.moveNodeLevel(tile.gx, tile.gz, oldSurfaceLvl, 1, false);
    }
    this.streams.rebuild(this.tiles, this.gridSize);
    this.syncRampsAndTracks();
    this.syncRoads();
    this.refreshWaterTileCoords();
    return true;
  }

  public sculptTerrain(tile: TileData, delta: 1 | -1): boolean {
    if (tile.prop) return false;

    // Lowering a ramped tile treats the ramp as one extra step: removes ONLY the ramp first!
    if (delta === -1 && (tile.rampDir !== null || tile.cornerRamp !== null)) {
      const lowY = tile.kind === 'water' ? 0.36 : tile.elevation;
      tile.manualRamp = false;
      if (tile.cornerRamp !== null) {
        this.applyTileCornerRamp(tile, null, lowY);
      } else {
        this.applyTileRamp(tile, null, lowY);
      }
      this.syncRampsAndTracks();
      this.syncRoads();
      this.refreshWaterTileCoords();
      if (tile.hasStream) this.streams.rebuild(this.tiles, this.gridSize);
      return true;
    }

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
    const surfaceRoad = this.roads.getNode(tile.gx, tile.gz, oldSurfaceLvl);
    const hasGroundedRoad =
      surfaceRoad !== undefined && (!surfaceRoad.isWater || tile.kind === 'water');

    if ((surfaceNode && !surfaceNode.isTunnel) || hasGroundedRoad) {
      if (nextKind === 'summit') return false;
      if (oldSurfaceLvl !== nextSurfaceLvl) {
        if (surfaceNode && !surfaceNode.isTunnel && this.tracks.hasNode(tile.gx, tile.gz, nextSurfaceLvl)) {
          return false;
        }
        if (hasGroundedRoad && this.roads.hasNode(tile.gx, tile.gz, nextSurfaceLvl)) {
          return false;
        }
      }
    }

    if (surfaceNode && !surfaceNode.isTunnel) {
      if (oldSurfaceLvl === nextSurfaceLvl) {
        // grass <-> water keeps surface level 1 and toggles bridge mode
        surfaceNode.isWater = nextKind === 'water';
      } else {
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

    if (hasGroundedRoad && surfaceRoad) {
      if (oldSurfaceLvl === nextSurfaceLvl) {
        surfaceRoad.isWater = nextKind === 'water';
        if (nextKind === 'water') surfaceRoad.rampDir = null;
      } else {
        this.roads.moveNodeLevel(
          tile.gx,
          tile.gz,
          oldSurfaceLvl,
          nextSurfaceLvl,
          nextKind === 'water',
        );
      }
    }

    const wasSummit = tile.kind === 'summit';
    if (nextKind === 'summit') {
      tile.summitVariant = 0;
    } else {
      tile.summitVariant = undefined;
    }
    this.applyTileKind(tile, nextKind);
    if (nextKind === 'water' || nextKind === 'summit') {
      tile.hasStream = false;
      tile.streamVariant = undefined;
    }
    this.streams.rebuild(this.tiles, this.gridSize);
    if (wasSummit || nextKind === 'summit') {
      this.syncSnowCapAndNeighbors(tile);
    }
    this.syncRampsAndTracks();
    this.syncRoads();
    this.refreshWaterTileCoords();
    return true;
  }

  private refreshWaterTileCoords(): void {
    this.waterTileCoords = [];
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
        if (this.tiles[x][z].kind === 'water') {
          this.waterTileCoords.push(this.gridToWorld(x, z));
        }
      }
    }
  }

  private updateRainRipples(dt: number, raining: boolean): void {
    if (!raining || this.waterTileCoords.length === 0) {
      this.rippleMesh.visible = false;
      return;
    }
    this.rippleMesh.visible = true;
    for (let i = 0; i < this.rippleStates.length; i++) {
      const r = this.rippleStates[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        const pick = this.waterTileCoords[Math.floor(Math.random() * this.waterTileCoords.length)];
        r.x = pick.x + (Math.random() - 0.5) * 0.62;
        r.z = pick.z + (Math.random() - 0.5) * 0.62;
        r.age = 0;
        r.maxAge = 0.85 + Math.random() * 0.45;
      }
      const t = r.age / r.maxAge;
      const scale = 0.25 + t * 2.1 * (1 - t * 0.25);
      this.rippleDummy.position.set(r.x, this.waterMesh.position.y + 0.095, r.z);
      this.rippleDummy.scale.set(scale * (1 - t * 0.15), 1, scale * (1 - t * 0.15));
      this.rippleDummy.updateMatrix();
      this.rippleMesh.setMatrixAt(i, this.rippleDummy.matrix);
    }
    this.rippleMesh.instanceMatrix.needsUpdate = true;
  }

  public update(
    dt: number,
    elapsed: number,
    lanternStrength: number,
    snowing = false,
    raining = false,
  ): void {
    // Slowly accumulate snow on upward-facing structure roofs (~12s to full cover)
    // and gently melt it back (~8s) when snow is turned off.
    const curSnow = getRoofSnowAmount();
    const targetSnow = snowing ? 1 : 0;
    if (Math.abs(targetSnow - curSnow) > 0.001) {
      const rate = snowing ? 1 / 12 : 1 / 8;
      const next =
        targetSnow > curSnow
          ? Math.min(1, curSnow + rate * dt)
          : Math.max(0, curSnow - rate * dt);
      setRoofSnowAmount(next);
    }

    // Smoothly darken & gloss roofs when raining (~8s wet, ~7s dry)
    const curWet = getRoofWetAmount();
    const targetWet = raining ? 1 : 0;
    if (Math.abs(targetWet - curWet) > 0.001) {
      const rate = raining ? 1 / 8 : 1 / 7;
      const next =
        targetWet > curWet
          ? Math.min(1, curWet + rate * dt)
          : Math.max(0, curWet - rate * dt);
      setRoofWetAmount(next);
    }
    this.updateRainRipples(dt, raining);

    // Cozy warm glow boost on windows & lanterns during rain
    const effectiveLantern = Math.min(1, lanternStrength + curWet * 0.28);
    this.flushTerrainInstancesIfDirty();
    // Keep wave peak strictly below level-0 stream surface (0.230 + 0.010 + 0.090 = 0.330 < 0.338)
    this.waterMesh.position.y = 0.23 + Math.sin(elapsed * 1.4) * 0.01;
    this.train.update(
      dt,
      this.tracks,
      (gx, gz, lvl, moveDx, moveDz) => this.hasAdjacentStation(gx, gz, lvl, moveDx, moveDz),
      this.onStationStop,
    );
    const carTrainState = this.train.getCinematicState();
    this.cars.update(dt, elapsed, carTrainState.ready ? carTrainState.pos : null, effectiveLantern);
    this.streams.update(dt);

    const lanternLit = effectiveLantern > 0.22;
    this.lampLightScratch.length = 0;

    for (const tile of this.activePropTiles) {
        if (tile.extraLamps) {
          for (const lamp of tile.extraLamps) {
            if (lamp.spawnAge < 0.35) {
              lamp.spawnAge = Math.min(0.35, lamp.spawnAge + dt);
              const baseS = (lamp.mesh.userData.targetScale as number | undefined) ?? 1;
              const s = this.easeOutBack(lamp.spawnAge / 0.35) * baseS;
              lamp.mesh.scale.set(s, s, s);
            }
            if (lamp.glowMat) {
              if (lanternLit) {
                const flicker = 0.92 + Math.sin(elapsed * 5.2 + lamp.phase) * 0.08;
                lamp.glowMat.emissiveIntensity = (0.4 + effectiveLantern * 1.1) * flicker;
                if (lamp.lightOffset) {
                  this.lampLightScratch.push({
                    mesh: lamp.mesh,
                    lightOffset: lamp.lightOffset,
                    phase: lamp.phase,
                    isFootbridge: false,
                  });
                }
              } else {
                lamp.glowMat.emissiveIntensity = 0.35;
              }
            }
          }
        }
        const prop = tile.prop;
        if (!prop) continue;

        if (prop.spawnAge < 0.35) {
          prop.spawnAge = Math.min(0.35, prop.spawnAge + dt);
          const t = prop.spawnAge / 0.35;
          const baseS = (prop.mesh.userData.targetScale as number | undefined) ?? 1;
          const s = this.easeOutBack(t) * baseS;
          const fitX = (prop.mesh.userData.fitScaleX as number | undefined) ?? 1;
          const fitZ = (prop.mesh.userData.fitScaleZ as number | undefined) ?? 1;
          prop.mesh.scale.set(s * fitX, s, s * fitZ);
        }

        if (isTreePropType(prop.type)) {
          prop.mesh.rotation.z = Math.sin(elapsed * 1.5 + prop.phase) * 0.035;
          prop.mesh.rotation.x = Math.cos(elapsed * 1.2 + prop.phase) * 0.02;
        }

        if ((isLampPropType(prop.type) || prop.type === 'footbridge' || prop.type === 'waterwheel') && prop.glowMat) {
          if (lanternLit) {
            const flicker = 0.92 + Math.sin(elapsed * 5.2 + prop.phase) * 0.08;
            prop.glowMat.emissiveIntensity = (0.4 + effectiveLantern * 1.1) * flicker;
            if (prop.lightOffset) {
              this.lampLightScratch.push({
                mesh: prop.mesh,
                lightOffset: prop.lightOffset,
                phase: prop.phase,
                isFootbridge: prop.type === 'footbridge' || prop.type === 'waterwheel',
              });
            }
          } else {
            prop.glowMat.emissiveIntensity = 0.35;
          }
        }

        if (prop.spinParts) {
          for (const part of prop.spinParts) {
            part.obj.rotation[part.axis] += part.speed * dt;
          }
        }

        if (prop.crossingArms && prop.crossingArms.length === 2) {
          const trainState = this.train.getCinematicState();
          const dist =
            trainState.ready && Math.abs(trainState.pos.y - prop.mesh.position.y) < 0.35
              ? Math.hypot(
                  trainState.pos.x - prop.mesh.position.x,
                  trainState.pos.z - prop.mesh.position.z,
                )
              : 99;
          const closing = dist < 2.25;
          const targetAngle = closing ? 0.0 : 1.25;
          const cur = prop.crossingAngle ?? 1.25;
          const next = THREE.MathUtils.lerp(cur, targetAngle, 1 - Math.exp(-5.5 * dt));
          prop.crossingAngle = next;
          prop.crossingArms[0].rotation.x = -next;
          prop.crossingArms[1].rotation.x = next;
          if (prop.crossingLampMat) {
            const flash = closing ? (Math.sin(elapsed * 11 + prop.phase) > 0 ? 1.85 : 0.2) : 0.15;
            prop.crossingLampMat.emissiveIntensity = flash;
          }
        }

        if (prop.windowMat) {
          prop.windowMat.emissiveIntensity = 0.25 + effectiveLantern * 0.85;
        }
        if (prop.passengers) {
          prop.passengers.forEach((p, idx) => {
            p.position.y = 0.08 + Math.abs(Math.sin(elapsed * 3.2 + prop.phase + idx)) * 0.02;
          });
        }
        if (prop.smokePuffs) {
          const fallbackX = prop.type === 'bakery' ? -0.32 : prop.type === 'tea_house' ? 0.16 : 0.17;
          const fallbackY = prop.type === 'bakery' ? 0.62 : prop.type === 'tea_house' ? 0.77 : 0.76;
          const fallbackZ = prop.type === 'bakery' ? -0.06 : prop.type === 'tea_house' ? -0.18 : -0.09;
          for (let i = 0; i < prop.smokePuffs.length; i++) {
            const puff = prop.smokePuffs[i];
            const baseX = (puff.userData.baseX as number | undefined) ?? fallbackX;
            const baseY = (puff.userData.baseY as number | undefined) ?? fallbackY;
            const baseZ = (puff.userData.baseZ as number | undefined) ?? fallbackZ;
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

    // Distribute fixed PointLight pool across active lamps/footbridges (0 shader recompiles)
    const poolCount = this.lampLightPool.length;
    const srcCount = this.lampLightScratch.length;
    if (lanternLit && srcCount > 0) {
      const activeCount = Math.min(poolCount, srcCount);
      for (let i = 0; i < poolCount; i++) {
        const pl = this.lampLightPool[i];
        if (i < activeCount) {
          const srcIdx = activeCount === srcCount ? i : Math.floor((i * srcCount) / activeCount);
          const src = this.lampLightScratch[srcIdx];
          const rotY = src.mesh.rotation.y;
          const cos = Math.cos(rotY);
          const sin = Math.sin(rotY);
          const ox = src.lightOffset.x;
          const oy = src.lightOffset.y;
          const oz = src.lightOffset.z;
          this.lightPosScratch.set(
            src.mesh.position.x + ox * cos + oz * sin,
            src.mesh.position.y + oy,
            src.mesh.position.z - ox * sin + oz * cos,
          );
          pl.position.copy(this.lightPosScratch);
          pl.distance = src.isFootbridge ? 2.4 : 3.8;
          const flicker = 0.92 + Math.sin(elapsed * 5.2 + src.phase) * 0.08;
          pl.intensity = effectiveLantern * 1.8 * flicker;
        } else {
          pl.intensity = 0;
        }
      }
    } else {
      for (let i = 0; i < poolCount; i++) {
        this.lampLightPool[i].intensity = 0;
      }
    }
  }

  public gridToWorld(gx: number, gz: number): { x: number; z: number } {
    return {
      x: gx * TILE_SIZE - this.half + TILE_SIZE / 2,
      z: gz * TILE_SIZE - this.half + TILE_SIZE / 2,
    };
  }

  private buildTabletopBase(): void {
    const baseGeo = new THREE.BoxGeometry(this.gridSize + 0.4, 1.1, this.gridSize + 0.4);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x7a5743,
      roughness: 0.92,
      metalness: 0.02,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = -0.55;
    base.receiveShadow = true;
    this.baseGroup.add(base);

    const rimGeo = new THREE.BoxGeometry(this.gridSize + 0.56, 0.24, this.gridSize + 0.56);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x5d4132,
      roughness: 0.95,
    });
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.y = -1.05;
    this.baseGroup.add(rim);
  }

  private buildTerrain(withFeatures = true): void {
    this.initTerrainInstancedMeshes();
    const mid = (this.gridSize - 1) * 0.5;
    for (let x = 0; x < this.gridSize; x++) {
      this.tiles[x] = [];
      for (let z = 0; z < this.gridSize; z++) {
        let kind: TileKind = 'grass';
        if (withFeatures) {
          const streamCenter = mid + Math.sin(x * 0.45) * 2.1;
          const isWater = Math.abs(z - streamCenter) < 1.05;
          const distHill1 = Math.hypot(x - 2.5, z - 2.5);
          const distHill2 = Math.hypot(x - (this.gridSize - 3), z - (this.gridSize - 3.5));
          const isHill = !isWater && (distHill1 < 3.2 || distHill2 < 2.9);
          kind = isWater ? 'water' : isHill ? 'hill' : 'grass';
        }
        const elevation = elevationForKind(kind);

        this.tiles[x][z] = {
          gx: x,
          gz: z,
          kind,
          elevation,
          topY: elevation,
          mesh: null,
          rampDir: null,
          cornerRamp: null,
          rampHighY: elevation,
          manualRamp: false,
        };
      }
    }
    this.syncTerrainInstances();

    const waterGeo = new THREE.BoxGeometry(this.gridSize - 0.05, 0.18, this.gridSize - 0.05);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x67b6c9,
      roughness: 0.18,
      metalness: 0.08,
      transparent: true,
      opacity: 0.76,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = 0.23;
    this.waterMesh.receiveShadow = true;
    this.root.add(this.waterMesh);
  }

  private terrainBucketForTile(kind: TileKind, gx: number, gz: number): number {
    if (kind === 'water') return 0;
    if (kind === 'grass') return (gx + gz) % 2 === 0 ? 1 : 2;
    if (kind === 'hill') return 3;
    if (kind === 'mountain') return 4;
    if (kind === 'highland') return 5;
    if (kind === 'alpine') return 6;
    return 7; // peak or summit
  }

  private initTerrainInstancedMeshes(): void {
    this.disposeTerrainInstancedMeshes();
    const bucketMats: [THREE.MeshStandardMaterial, number][] = [
      [this.riverbedMat, 0],
      [this.grassLightMat, 1],
      [this.grassDarkMat, 1],
      [this.hillMat, 2],
      [this.mountainMat, 3],
      [this.highlandMat, 4],
      [this.alpineMat, 5],
      [this.peakMat, 6],
    ];
    const maxCount = this.gridSize * this.gridSize;
    for (let i = 0; i < bucketMats.length; i++) {
      const [mat, lvl] = bucketMats[i];
      const inst = new THREE.InstancedMesh(this.unitTileGeo, mat, maxCount);
      inst.count = 0;
      inst.visible = false;
      inst.castShadow = lvl >= 2;
      inst.receiveShadow = true;
      inst.userData = { terrainBucket: i, bucketLevel: lvl };
      this.root.add(inst);
      this.terrainInstancedMeshes.push(inst);
      this.terrainBucketTiles.push([]);
    }
  }

  private disposeTerrainInstancedMeshes(): void {
    for (const inst of this.terrainInstancedMeshes) {
      this.root.remove(inst);
      inst.dispose();
    }
    this.terrainInstancedMeshes.length = 0;
    this.terrainBucketTiles.length = 0;
  }

  private flushTerrainInstancesIfDirty(): void {
    if (this.terrainInstancesDirty) {
      this.syncTerrainInstances();
    }
  }

  private syncTerrainInstances(): void {
    if (this.terrainInstancedMeshes.length === 0) return;
    const counts = [0, 0, 0, 0, 0, 0, 0, 0];
    const dummy = this.terrainInstDummy;
    dummy.rotation.set(0, 0, 0);

    for (let x = 0; x < this.gridSize; x++) {
      const row = this.tiles[x];
      if (!row) continue;
      for (let z = 0; z < this.gridSize; z++) {
        const tile = row[z];
        // Sloped ramps/corner ramps use their own individual tile.mesh
        if (tile.mesh) continue;
        const tileLvl = levelForKind(tile.kind);
        if (this.tunnelXRayEnabled && tileLvl > this.xrayLevel + 1) continue;
        if (this.tunnelFpvCutout && this.tracks.isTunnel(x, z)) continue;

        const b = this.terrainBucketForTile(tile.kind, x, z);
        const idx = counts[b]++;
        const world = this.gridToWorld(x, z);
        // Carve a slight recessed channel underneath stream tiles (matching normal river depth)
        const effElev =
          tile.hasStream && tile.kind !== 'water'
            ? Math.max(0.14, tile.elevation - 0.1)
            : tile.elevation;
        dummy.position.set(world.x, effElev / 2, world.z);
        dummy.scale.set(1, effElev, 1);
        dummy.updateMatrix();
        this.terrainInstancedMeshes[b].setMatrixAt(idx, dummy.matrix);
        this.terrainBucketTiles[b][idx] = tile;
      }
    }

    this.raycastTargets.length = 0;
    for (let b = 0; b < this.terrainInstancedMeshes.length; b++) {
      const inst = this.terrainInstancedMeshes[b];
      const c = counts[b];
      inst.count = c;
      this.terrainBucketTiles[b].length = c;
      inst.visible = c > 0;
      const lvl = inst.userData.bucketLevel as number;
      const faded = this.tunnelXRayEnabled && this.xrayLevel < lvl;
      inst.castShadow = !faded && lvl >= 2;
      inst.receiveShadow = !faded;
      if (c > 0) {
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.computeBoundingBox();
        this.raycastTargets.push(inst);
      }
    }
    for (const rampMesh of this.tileMeshes) {
      if (rampMesh.visible) {
        this.raycastTargets.push(rampMesh);
      }
    }
    this.terrainInstancesDirty = false;
  }

  private clearTileRampMesh(tile: TileData): void {
    if (!tile.mesh) return;
    tile.mesh.geometry.dispose();
    this.root.remove(tile.mesh);
    const idx = this.tileMeshes.indexOf(tile.mesh);
    if (idx !== -1) this.tileMeshes.splice(idx, 1);
    tile.mesh = null;
  }

  private setTileRampMesh(tile: TileData, geo: THREE.BufferGeometry): void {
    const world = this.gridToWorld(tile.gx, tile.gz);
    const mat = this.materialForKind(tile.kind, tile.gx, tile.gz);
    const tileLvl = levelForKind(tile.kind);
    const faded = this.tunnelXRayEnabled && this.xrayLevel < tileLvl;
    const hideUpper = this.tunnelXRayEnabled && tileLvl > this.xrayLevel + 1;
    const hideFpv = this.tunnelFpvCutout && this.tracks.isTunnel(tile.gx, tile.gz);

    if (tile.mesh) {
      tile.mesh.geometry.dispose();
      tile.mesh.geometry = geo;
      tile.mesh.material = mat;
    } else {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData = { gx: tile.gx, gz: tile.gz };
      this.root.add(mesh);
      this.tileMeshes.push(mesh);
      tile.mesh = mesh;
    }
    tile.mesh.position.set(world.x, 0, world.z);
    tile.mesh.visible = !(hideUpper || hideFpv);
    tile.mesh.castShadow = !faded;
    tile.mesh.receiveShadow = !faded;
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
    this.syncRoads();
    this.refreshWaterTileCoords();
  }

  private syncRampsAndTracks(): void {
    let streamRampChanged = false;
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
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
          if (tile.hasStream) streamRampChanged = true;
        }
      }
    }

    // Second pass: only adapt corner tiles where the user explicitly placed a manual ramp
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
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
              ? 0.385
              : levelElev + 0.025
            : isSurfaceNode
              ? tile.topY + 0.025
              : levelElev + 0.025;
        const rampSpan = rampDir
          ? elevRampDir
            ? LEVEL_STEP
            : tile.kind === 'water'
              ? tile.rampHighY - 0.36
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

    if (streamRampChanged) {
      this.streams.rebuild(this.tiles, this.gridSize);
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
      tile.topY = rampDir ? (0.36 + highY) / 2 : 0.36;
      return;
    }

    if (tile.snowCap) {
      this.root.remove(tile.snowCap);
      tile.snowCap.geometry.dispose();
      tile.snowCap = undefined;
    }

    const size = TILE_SIZE * 0.985;
    if (!rampDir) {
      this.clearTileRampMesh(tile);
      tile.topY = tile.elevation;
      this.syncSnowCap(tile);
      this.terrainInstancesDirty = true;
      return;
    }

    const [dx, dz] = rampDir;
    const recess = tile.hasStream ? 0.1 : 0;
    this.setTileRampMesh(
      tile,
      this.createRampGeometry(
        size,
        Math.max(0.08, tile.elevation - recess),
        Math.max(0.14, highY - recess),
        [dx, dz],
      ),
    );
    tile.topY = (tile.elevation + highY) / 2;
    this.syncSnowCap(tile);
    this.terrainInstancesDirty = true;
  }

  private applyTileCornerRamp(
    tile: TileData,
    cornerDir: [number, number] | null,
    highY: number,
  ): void {
    tile.cornerRamp = cornerDir;
    tile.rampHighY = highY;
    if (tile.kind === 'water') return;

    if (tile.snowCap) {
      this.root.remove(tile.snowCap);
      tile.snowCap.geometry.dispose();
      tile.snowCap = undefined;
    }

    const size = TILE_SIZE * 0.985;
    if (!cornerDir) {
      this.clearTileRampMesh(tile);
      tile.topY = tile.elevation;
      this.syncSnowCap(tile);
      this.terrainInstancesDirty = true;
      return;
    }

    this.setTileRampMesh(
      tile,
      this.createCornerRampGeometry(size, tile.elevation, highY, cornerDir[0], cornerDir[1]),
    );
    tile.topY = (tile.elevation + highY) / 2;
    this.syncSnowCap(tile);
    this.terrainInstancesDirty = true;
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
    const starterTrees: [number, number, TreePropType][] = [
      [2, 2, 'tree_blossom'],
      [3, 1, 'tree_pine'],
      [1, 3, 'tree_oak'],
      [5, 4, 'tree_willow'],
      [12, 3, 'tree_cypress'],
      [13, 12, 'tree_blossom'],
      [11, 13, 'tree_pine'],
      [4, 12, 'tree_oak'],
    ];
    for (const [gx, gz, treeType] of starterTrees) {
      const tile = this.tiles[gx]?.[gz];
      if (tile) {
        this.placeProp(tile, treeType, false);
      }
    }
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

    this.clearTileRampMesh(tile);
    this.syncSnowCap(tile);
    this.terrainInstancesDirty = true;
  }

  private captureSnapshot(): WorldSnapshot {
    const terrain: TileKind[][] = [];
    const props: WorldSnapshot['props'] = [];
    const manualRamps: NonNullable<WorldSnapshot['manualRamps']> = [];
    const summitVariants: NonNullable<WorldSnapshot['summitVariants']> = [];
    for (let x = 0; x < this.gridSize; x++) {
      terrain[x] = [];
      for (let z = 0; z < this.gridSize; z++) {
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
        if (tile.prop && !tile.prop.isPartner) {
          const entry: WorldSnapshot['props'][number] = {
            gx: x,
            gz: z,
            type: tile.prop.type,
            rotY: tile.prop.mesh.rotation.y,
          };
          if (tile.prop.offsetX) entry.offsetX = tile.prop.offsetX;
          if (tile.prop.offsetZ) entry.offsetZ = tile.prop.offsetZ;
          if (tile.prop.variant !== undefined) entry.variant = tile.prop.variant;
          props.push(entry);
        }
        if (tile.extraLamps) {
          for (const lamp of tile.extraLamps) {
            const entry: WorldSnapshot['props'][number] = {
              gx: x,
              gz: z,
              type: lamp.type,
              rotY: lamp.mesh.rotation.y,
            };
            if (lamp.offsetX) entry.offsetX = lamp.offsetX;
            if (lamp.offsetZ) entry.offsetZ = lamp.offsetZ;
            if (lamp.variant !== undefined) entry.variant = lamp.variant;
            props.push(entry);
          }
        }
      }
    }

    const tracks: WorldSnapshot['tracks'] = [];
    for (const node of this.tracks.getAllNodes()) {
      const elevRamp = this.elevatedBridgeRamps.get(`${node.gx},${node.gz},${node.level}`);
      const tEntry: WorldSnapshot['tracks'][number] = {
        gx: node.gx,
        gz: node.gz,
        level: node.level,
        switchBranch: node.switchBranch,
      };
      if (node.isTunnel) tEntry.isTunnel = true;
      if (node.isWater) tEntry.isBridge = true;
      if (elevRamp) tEntry.rampDir = [elevRamp[0], elevRamp[1]];
      if (node.tunnelOpenDirs && node.tunnelOpenDirs.size > 0) {
        tEntry.openDirs = Array.from(node.tunnelOpenDirs);
      }
      if (node.portalLabel) tEntry.portalLabel = node.portalLabel;
      tracks.push(tEntry);
    }
    const roads = this.roads.serialize();
    const snap: WorldSnapshot = {
      gridSize: this.gridSize,
      theme: this.currentTheme,
      terrain,
      props,
      tracks,
    };
    if (this.currentSeed) snap.seed = this.currentSeed;
    if (manualRamps.length > 0) snap.manualRamps = manualRamps;
    if (roads.length > 0) snap.roads = roads;
    const streams: ([number, number] | [number, number, number])[] = [];
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
        const st = this.tiles[x][z];
        if (st.hasStream) {
          streams.push(st.streamVariant ? [x, z, st.streamVariant] : [x, z]);
        }
      }
    }
    if (summitVariants.length > 0) snap.summitVariants = summitVariants;
    if (streams.length > 0) snap.streams = streams;
    return snap;
  }

  private restoreSnapshot(snap: WorldSnapshot): void {
    this.currentSeed = snap.seed ?? '';
    const nextTheme: MapTheme = snap.theme === 'desert' ? 'desert' : 'valley';
    this.currentTheme = nextTheme;
    const snapSize = snap.gridSize ?? snap.terrain.length;
    if (snapSize > 0 && snapSize !== this.gridSize) {
      this.rebuildBoardForSize(snapSize, false);
    }
    this.setTheme(nextTheme);

    const variantMap = new Map<string, number>();
    if (snap.summitVariants) {
      for (const v of snap.summitVariants) {
        variantMap.set(`${v.gx},${v.gz}`, v.variant);
      }
    }

    this.activePropTiles.clear();
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
        const tile = this.tiles[x][z];
        if (tile.prop) {
          tile.prop.mesh.traverse((obj) => {
            if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
          });
          this.root.remove(tile.prop.mesh);
          tile.prop = undefined;
        }
        if (tile.extraLamps) {
          for (const lamp of tile.extraLamps) {
            lamp.mesh.traverse((obj) => {
              if (obj instanceof THREE.Mesh && !obj.userData.sharedGeo) obj.geometry.dispose();
            });
            this.root.remove(lamp.mesh);
          }
          tile.extraLamps = undefined;
        }
        tile.summitVariant = variantMap.get(`${x},${z}`) ?? 0;
        tile.hasStream = false;
        tile.streamVariant = undefined;
        this.applyTileKind(tile, snap.terrain[x][z]);
      }
    }

    // Second pass so adjacent summit tiles connect smoothly once all terrain is restored
    for (let x = 0; x < this.gridSize; x++) {
      for (let z = 0; z < this.gridSize; z++) {
        if (this.tiles[x][z].kind === 'summit') {
          this.syncSnowCap(this.tiles[x][z]);
        }
      }
    }

    this.elevatedBridgeRamps.clear();
    // Load streams BEFORE manualRamps so stream ramps are immediately recessed on reload
    if (snap.streams) {
      for (const entry of snap.streams) {
        const [sx, sz, sv] = entry;
        const st = this.tiles[sx]?.[sz];
        if (st && st.kind !== 'water') {
          st.hasStream = true;
          st.streamVariant = sv ?? 0;
        }
      }
    }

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
    this.roads.clear();
    this.streams.clearMeshes();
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
            ? 0.385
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
      if (t.portalLabel) {
        this.tracks.setPortalLabel(tile.gx, tile.gz, level, t.portalLabel);
      }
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
    // Load roads BEFORE syncRampsAndTracks so viaducts see crossings on reload/undo/redo!
    this.roads.loadFromSerialized(snap.roads, (gx, gz, lvl) => this.tracks.hasNode(gx, gz, lvl));
    this.streams.rebuild(this.tiles, this.gridSize);
    this.syncRampsAndTracks();
    this.cars.onNetworkChanged();
    this.refreshWaterTileCoords();

    for (const p of snap.props) {
      const tile = this.tiles[p.gx]?.[p.gz];
      if (tile) {
        this.placeProp(
          tile,
          p.type,
          false,
          p.rotY,
          p.offsetX !== undefined || p.offsetZ !== undefined
            ? { ox: p.offsetX ?? 0, oz: p.offsetZ ?? 0 }
            : undefined,
          undefined,
          undefined,
          p.variant,
        );
      }
    }

    // Ensure elevated bridge/viaduct crossings also have their animated level_crossing gate on load!
    for (const rNode of this.roads.getAllNodes()) {
      if (rNode.rampDir) continue;
      const tile = this.tiles[rNode.gx]?.[rNode.gz];
      if (!tile || tile.prop) continue;
      this.syncBridgeCrossingsForTile(tile, rNode.level);
    }
  }

  private easeOutBack(t: number): number {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
}
