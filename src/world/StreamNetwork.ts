import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapTheme, TileKind } from './DioramaScene';

export interface StreamTileView {
  gx: number;
  gz: number;
  kind: TileKind;
  elevation: number;
  topY: number;
  hasStream?: boolean;
  streamVariant?: number; // 0=normal wavy, 1=cove (wide water), 2=peninsula (wide bank), 3=organic curve
  rampDir?: [number, number] | null;
  rampHighY?: number;
}

export interface StreamBankAnchor {
  ox: number; // local offset from tile center (-0.5..0.5)
  oz: number;
  nx: number; // inward normal pointing toward water (used to lean palms/willows over the pond)
  nz: number;
  bankWidth: number;
  isWide: boolean;
}

export const STREAM_VARIANT_LABELS = [
  'Normal',
  'Margem Larga',
] as const;

const STREAM_RECESS = 0.1; // Matches DioramaScene syncTerrainInstances & applyTileRamp recess under stream blocks
const WATER_Y_OFF = -0.022; // Sits recessed 0.022 below rim AND strictly above river wave peak (0.338 vs 0.330 -> zero bleed/Z-fighting!)
const RIVER_SURFACE_Y = 0.32; // Baseline top surface of DioramaScene's waterMesh (0.23 + 0.18 / 2; wave peaks at 0.330)
const TILE_HALF = 0.493; // Exact half-width of terrain tile blocks (0.985 / 2)
const TILE_SEAM = 0.5; // Exact grid boundary (zero overlap -> zero water-water Z-fighting!)
const BANK_M = 0.13; // Fixed, universal earth/sand bank width (matches ramps, waterfalls, and concave radii!)
const CONV_R = 0.19; // Smooth rounded radius on convex outer corners (strictly inside BANK_M rim)
const CONV_WIDE_R = 0.34; // Smooth single wide beach arc on "Margem Larga" corner tiles!
const ARC_SEGS = 6;

// Exact match to DioramaScene materials (valley & desert)
const PALETTE = {
  valley: {
    water: 0x73acb4, // 0x67b6c9 * 0.76 + 0x9b8a72 * 0.24
    pebbleA: 0x8f8c84,
    pebbleB: 0xa6a29a,
    moss: 0x6f9454,
    terrain: {
      grassA: 0x8ab86d,
      grassB: 0x7fae63,
      hill: 0x95c275,
      mountain: 0x85a873,
      highland: 0x7e8a7e,
      alpine: 0x74767a,
      peak: 0x696c72,
    },
  },
  desert: {
    water: 0x61a99e, // 0x46b0b0 * 0.76 + 0xb59564 * 0.24
    pebbleA: 0xb97252,
    pebbleB: 0x9d5d41,
    moss: 0xc29e62,
    terrain: {
      grassA: 0xe5c78a,
      grassB: 0xdab97a,
      hill: 0xd6a465,
      mountain: 0xc47e52,
      highland: 0x9c9286,
      alpine: 0x878079,
      peak: 0x75706b,
    },
  },
};

function terrainHexForTile(theme: MapTheme, kind: TileKind, gx: number, gz: number): number {
  const t = PALETTE[theme].terrain;
  if (kind === 'grass') return (gx + gz) % 2 === 0 ? t.grassA : t.grassB;
  if (kind === 'hill') return t.hill;
  if (kind === 'mountain') return t.mountain;
  if (kind === 'highland') return t.highland;
  if (kind === 'alpine') return t.alpine;
  return t.peak;
}

const _color = new THREE.Color();
const _mat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

function hashCell(gx: number, gz: number): number {
  let n = gx * 374761393 + gz * 668265263;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

/**
 * Samples a circular arc around (cx, cz) with radius r from startAng to endAng.
 */
function sampleCircleArc(
  cx: number,
  cz: number,
  r: number,
  startAng: number,
  endAng: number,
  segs: number,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= segs; i++) {
    const a = startAng + (endAng - startAng) * (i / segs);
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return out;
}

/**
 * Adds a single triangle in world space with verified +Y upward normal (for flat caps).
 */
function pushCapTri(
  pos: number[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  y: number,
): void {
  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
  if (Math.abs(ny) < 1e-8) return;
  if (ny > 0) {
    pos.push(ax, y, az, bx, y, bz, cx, y, cz);
  } else {
    pos.push(ax, y, az, cx, y, cz, bx, y, bz);
  }
}

/**
 * Adds a vertical side wall quad between (ax, az) and (bx, bz) from botY to topY
 * with outward normal controlled explicitly by `flip`.
 */
function pushWallQuad(
  pos: number[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  topY: number,
  botY: number,
  flip = false,
): void {
  if (Math.hypot(bx - ax, bz - az) < 1e-5) return;
  if (!flip) {
    pos.push(ax, topY, az, ax, botY, az, bx, botY, bz);
    pos.push(ax, topY, az, bx, botY, bz, bx, topY, bz);
  } else {
    pos.push(ax, topY, az, bx, botY, bz, ax, botY, az);
    pos.push(ax, topY, az, bx, topY, bz, bx, botY, bz);
  }
}

function finalizePosGeo(pos: number[], colorHex?: number): THREE.BufferGeometry | null {
  if (pos.length < 9) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.computeVertexNormals();
  if (colorHex !== undefined) {
    const count = pos.length / 3;
    const cols = new Float32Array(count * 3);
    _color.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      cols[idx] = _color.r;
      cols[idx + 1] = _color.g;
      cols[idx + 2] = _color.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  return geo;
}

/**
 * Watertight star-shaped water volume centered around (cx, cz).
 * Zero earcut, zero inverted normals, zero spikes ever!
 */
function buildStarWaterPrism(
  cx: number,
  cz: number,
  pts: [number, number][],
  depth: number,
  topY: number,
): THREE.BufferGeometry | null {
  if (pts.length < 3) return null;
  const pos: number[] = [];
  const botY = topY - depth;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    pushCapTri(pos, cx, cz, a[0], a[1], b[0], b[1], topY);
    // Skip internal vertical walls lying flush on open water-water tile seams (±0.5)
    // so they never Z-fight or cast dark seam lines across open lagoons!
    const onSeamX = Math.abs(Math.abs(a[0] - cx) - TILE_SEAM) < 0.002 && Math.abs(Math.abs(b[0] - cx) - TILE_SEAM) < 0.002;
    const onSeamZ = Math.abs(Math.abs(a[1] - cz) - TILE_SEAM) < 0.002 && Math.abs(Math.abs(b[1] - cz) - TILE_SEAM) < 0.002;
    if (!onSeamX && !onSeamZ) {
      const midX = (a[0] + b[0]) * 0.5 - cx;
      const midZ = (a[1] + b[1]) * 0.5 - cz;
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const dot = -ez * midX + ex * midZ;
      pushWallQuad(pos, a[0], a[1], b[0], b[1], topY, botY, dot < 0);
    }
  }
  return finalizePosGeo(pos);
}

/**
 * Watertight earth corner fan from `cornerPt` to an ordered polyline `ringPts`.
 * Guarantees all triangles stay strictly inside the corner bounding box with +Y normals!
 */
function buildBankCornerFan(
  cornerPt: [number, number],
  ringPts: [number, number][],
  depth: number,
  topY: number,
  hex: number,
): THREE.BufferGeometry | null {
  if (ringPts.length < 2) return null;
  const pos: number[] = [];
  const botY = topY - depth;
  const [cx, cz] = cornerPt;
  for (let i = 0; i < ringPts.length - 1; i++) {
    const a = ringPts[i];
    const b = ringPts[i + 1];
    pushCapTri(pos, cx, cz, a[0], a[1], b[0], b[1], topY);
    const outX = (a[0] + b[0]) * 0.5 - cx;
    const outZ = (a[1] + b[1]) * 0.5 - cz;
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    // True outward normal of pushWallQuad(flip=false) is (-ez, 0, +ex)
    const dot = -ez * outX + ex * outZ;
    pushWallQuad(pos, a[0], a[1], b[0], b[1], topY, botY, dot < 0);
  }
  // Close the first and last radial spoke walls so exposed cliff-top corner caps are 100% solid!
  const first = ringPts[0];
  const last = ringPts[ringPts.length - 1];
  const midRefX = ringPts[Math.floor(ringPts.length / 2)][0];
  const midRefZ = ringPts[Math.floor(ringPts.length / 2)][1];
  {
    const ex = first[0] - cx;
    const ez = first[1] - cz;
    const outX = (cx + first[0]) * 0.5 - midRefX;
    const outZ = (cz + first[1]) * 0.5 - midRefZ;
    pushWallQuad(pos, cx, cz, first[0], first[1], topY, botY, -ez * outX + ex * outZ < 0);
  }
  {
    const ex = cx - last[0];
    const ez = cz - last[1];
    const outX = (last[0] + cx) * 0.5 - midRefX;
    const outZ = (last[1] + cz) * 0.5 - midRefZ;
    pushWallQuad(pos, last[0], last[1], cx, cz, topY, botY, -ez * outX + ex * outZ < 0);
  }
  return finalizePosGeo(pos, hex);
}

function colorizePush(
  bucket: THREE.BufferGeometry[],
  rawGeo: THREE.BufferGeometry,
  hex: number,
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  rawGeo.dispose();
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _pos.set(px, py, pz);
  _scale.set(sx, sy, sz);
  _mat.compose(_pos, _quat, _scale);
  geo.applyMatrix4(_mat);

  const count = geo.attributes.position.count;
  const cols = new Float32Array(count * 3);
  _color.setHex(hex);
  for (let i = 0; i < count; i++) {
    const idx = i * 3;
    cols[idx] = _color.r;
    cols[idx + 1] = _color.g;
    cols[idx + 2] = _color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  bucket.push(geo);
}

/**
 * Adds a single quad (two triangles) oriented along a ramp axis with upward normals
 * and V increasing uphill so waterfallTex (scrolling offset.y += dt) flows DOWNHILL.
 */
function pushSlopedQuad(
  bucket: THREE.BufferGeometry[],
  cx: number,
  cz: number,
  fx: number,
  fz: number,
  px: number,
  pz: number,
  s0: number,
  y0: number,
  s1: number,
  y1: number,
  wMin: number,
  wMax: number,
  v0: number,
  v1: number,
): void {
  const x00 = cx + fx * s0 + px * wMin;
  const z00 = cz + fz * s0 + pz * wMin;
  const x01 = cx + fx * s0 + px * wMax;
  const z01 = cz + fz * s0 + pz * wMax;
  const x11 = cx + fx * s1 + px * wMax;
  const z11 = cz + fz * s1 + pz * wMax;
  const x10 = cx + fx * s1 + px * wMin;
  const z10 = cz + fz * s1 + pz * wMin;

  const positions = new Float32Array([
    x00, y0, z00,
    x01, y0, z01,
    x11, y1, z11,
    x00, y0, z00,
    x11, y1, z11,
    x10, y1, z10,
  ]);
  const uvs = new Float32Array([
    0, v0,
    1, v0,
    1, v1,
    0, v0,
    1, v1,
    0, v1,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  bucket.push(geo);
}

/**
 * Adds a solid 6-face sloped earth curb matching the exact ramp slope and recess,
 * flush along one perpendicular side of a ramp stream chute.
 */
function addSlopedBankPrism(
  bucket: THREE.BufferGeometry[],
  cx: number,
  cz: number,
  fx: number,
  fz: number,
  px: number,
  pz: number,
  s0: number,
  s1: number,
  wMin: number,
  wMax: number,
  lowBedY: number,
  lowTopY: number,
  highBedY: number,
  highTopY: number,
  hex: number,
): void {
  const pt = (s: number, w: number, y: number): [number, number, number] => [
    cx + fx * s + px * w,
    y,
    cz + fz * s + pz * w,
  ];
  const b00 = pt(s0, wMin, lowBedY);
  const b01 = pt(s0, wMax, lowBedY);
  const b11 = pt(s1, wMax, highBedY);
  const b10 = pt(s1, wMin, highBedY);
  const t00 = pt(s0, wMin, lowTopY);
  const t01 = pt(s0, wMax, lowTopY);
  const t11 = pt(s1, wMax, highTopY);
  const t10 = pt(s1, wMin, highTopY);

  const verts: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushQuad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };
  // Top face (+up)
  pushQuad(t00, t01, t11, t10);
  // Bottom face (-up)
  pushQuad(b00, b10, b11, b01);
  // Low cap (-f)
  pushQuad(b00, b01, t01, t00);
  // High cap (+f)
  pushQuad(b11, b10, t10, t11);
  // Side wMin (-p)
  pushQuad(b10, b00, t00, t10);
  // Side wMax (+p)
  pushQuad(b01, b11, t11, t01);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  geo.computeVertexNormals();
  const count = verts.length / 3;
  const cols = new Float32Array(count * 3);
  _color.setHex(hex);
  for (let i = 0; i < count; i++) {
    const idx = i * 3;
    cols[idx] = _color.r;
    cols[idx + 1] = _color.g;
    cols[idx + 2] = _color.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  bucket.push(geo);
}

/**
 * Neutral white-on-white silky streak texture modulated directly by waterfallMat.color,
 * so waterfalls match BOTH valley and desert water hues pixel-for-pixel.
 */
function createWaterfallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e8f4f5';
  ctx.fillRect(0, 0, 128, 256);

  const drawRibbon = (x: number, y: number, w: number, h: number, alpha: number) => {
    const paint = (oy: number) => {
      const g = ctx.createLinearGradient(0, oy, 0, oy + h);
      g.addColorStop(0, 'rgba(255, 255, 255, 0)');
      g.addColorStop(0.28, `rgba(255, 255, 255, ${alpha})`);
      g.addColorStop(0.72, `rgba(255, 255, 255, ${alpha * 0.85})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, oy, w, h);
    };
    paint(y);
    if (y + h > 256) paint(y - 256);
    if (y < 0) paint(y + 256);
  };

  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.045)';
    ctx.fillRect(i * 22 + 4, 0, 6, 256);
  }
  const ribbons: [number, number, number, number, number][] = [
    [10, 14, 7, 94, 0.55],
    [28, 122, 6, 82, 0.45],
    [44, 38, 9, 108, 0.65],
    [64, 166, 7, 88, 0.52],
    [80, 6, 8, 96, 0.58],
    [98, 134, 6, 80, 0.45],
    [112, 54, 8, 104, 0.62],
    [18, 198, 5, 68, 0.36],
    [54, 208, 5, 64, 0.38],
    [90, 198, 5, 72, 0.38],
  ];
  for (const [x, y, w, h, alpha] of ribbons) {
    drawRibbon(x, y, w, h, alpha);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Consolidated stream & waterfall renderer:
 * - Natural raised earth banks matching each tile's exact kind/theme color on dry outer edges
 * - Smoothly rounded outer corners on pools & 2x2+ lagoons (zero center holes or stair-step notches!)
 * - Exact water hue matching DioramaScene's river water in both Valley & Desert themes
 * - Silky animated waterfalls matching the exact channel width between banks
 * - Renders in only 4 draw calls total across the entire map
 */
export class StreamNetwork {
  public readonly group = new THREE.Group();
  private readonly detailMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.0,
    flatShading: false,
  });
  private readonly waterMat = new THREE.MeshStandardMaterial({
    color: PALETTE.valley.water,
    roughness: 0.18,
    metalness: 0.08,
    transparent: false,
    opacity: 1.0,
    depthWrite: true,
  });
  private readonly waterfallTex: THREE.CanvasTexture;
  private readonly waterfallMat: THREE.MeshStandardMaterial;
  private readonly foamMat = new THREE.MeshStandardMaterial({
    color: 0xe6f6f7,
    roughness: 0.42,
    transparent: true,
    opacity: 0.85,
    flatShading: true,
  });

  private detailMesh: THREE.Mesh | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private waterfallMesh: THREE.Mesh | null = null;
  private foamMesh: THREE.Mesh | null = null;
  private theme: MapTheme = 'valley';
  private hasWaterfalls = false;
  private isSurfaceOccupied: (gx: number, gz: number) => boolean = () => false;
  private bankAnchors = new Map<string, StreamBankAnchor[]>();

  public setSurfaceOccupiedChecker(fn: (gx: number, gz: number) => boolean): void {
    this.isSurfaceOccupied = fn;
  }

  /**
   * Returns the closest dry-bank anchor point on a flat stream tile (for snapping
   * details, lamps, trees, or oasis palms cleanly onto dry land along the shore).
   */
  public getDryBankAnchor(
    gx: number,
    gz: number,
    clickLocalX?: number,
    clickLocalZ?: number,
  ): StreamBankAnchor | null {
    const list = this.bankAnchors.get(`${gx},${gz}`);
    if (!list || list.length === 0) return null;
    if (clickLocalX === undefined || clickLocalZ === undefined || list.length === 1) {
      return list[0];
    }
    let best = list[0];
    let bestD2 = Infinity;
    for (const a of list) {
      const dx = a.ox - clickLocalX;
      const dz = a.oz - clickLocalZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = a;
      }
    }
    return best;
  }

  constructor(parent: THREE.Object3D) {
    parent.add(this.group);
    this.waterfallTex = createWaterfallTexture();
    this.waterfallMat = new THREE.MeshStandardMaterial({
      color: PALETTE.valley.water,
      map: this.waterfallTex,
      roughness: 0.18,
      metalness: 0.06,
      transparent: false,
      opacity: 1.0,
      side: THREE.DoubleSide,
    });
  }

  public setTheme(theme: MapTheme): void {
    this.theme = theme;
    const waterHex = PALETTE[theme].water;
    this.waterMat.color.setHex(waterHex);
    this.waterfallMat.color.setHex(waterHex);
  }

  public setXRay(enabled: boolean): void {
    this.detailMat.transparent = enabled;
    this.detailMat.opacity = enabled ? 0.35 : 1;
    this.waterMat.transparent = enabled;
    this.waterMat.opacity = enabled ? 0.32 : 1.0;
    this.waterMat.depthWrite = !enabled;
    this.waterMat.needsUpdate = true;
    this.waterfallMat.transparent = enabled;
    this.waterfallMat.opacity = enabled ? 0.32 : 1.0;
    this.waterfallMat.needsUpdate = true;
    this.foamMat.opacity = enabled ? 0.25 : 0.85;
  }

  public update(dt: number): void {
    if (!this.hasWaterfalls) return;
    this.waterfallTex.offset.y += dt * 0.55;
  }

  public clearMeshes(): void {
    for (const m of [this.detailMesh, this.waterMesh, this.waterfallMesh, this.foamMesh]) {
      if (m) {
        this.group.remove(m);
        m.geometry.dispose();
      }
    }
    this.detailMesh = null;
    this.waterMesh = null;
    this.waterfallMesh = null;
    this.foamMesh = null;
    this.hasWaterfalls = false;
    this.bankAnchors.clear();
  }

  public rebuild(tiles: StreamTileView[][], gridSize: number): void {
    this.clearMeshes();
    const half = gridSize * 0.5;
    const toWorld = (gx: number, gz: number) => ({
      x: gx - half + 0.5,
      z: gz - half + 0.5,
    });
    const pal = PALETTE[this.theme];

    const detailGeos: THREE.BufferGeometry[] = [];
    const waterGeos: THREE.BufferGeometry[] = [];
    const fallGeos: THREE.BufferGeometry[] = [];
    const foamGeos: THREE.BufferGeometry[] = [];

    const isWet = (gx: number, gz: number): boolean => {
      const nb = tiles[gx]?.[gz];
      return Boolean(nb && (nb.hasStream || nb.kind === 'water'));
    };
    const rampHighOf = (t: StreamTileView): number =>
      t.rampHighY && t.rampHighY > t.elevation + 0.05 ? t.rampHighY : t.elevation + 0.56;

    // Relation from a tile at elevation `myElev` looking in direction (dx, dz) toward neighbor (gx+dx, gz+dz).
    // Properly accounts for ramp high/low edges and keeps ramp perpendicular side walls closed!
    const edgeRelation = (
      gx: number,
      gz: number,
      dx: number,
      dz: number,
      myElev: number,
    ): { kind: 'none' | 'same' | 'upper' | 'drop'; targetY: number; isRiver: boolean } => {
      const nb = tiles[gx + dx]?.[gz + dz];
      if (!nb || (!nb.hasStream && nb.kind !== 'water')) {
        return { kind: 'none', targetY: myElev, isRiver: false };
      }
      if (nb.kind === 'water') {
        return { kind: 'drop', targetY: RIVER_SURFACE_Y, isRiver: true };
      }
      if (nb.rampDir) {
        const [rdx, rdz] = nb.rampDir;
        if (rdx === -dx && rdz === -dz) {
          // Looking into the ramp's HIGH edge
          const nbY = rampHighOf(nb);
          if (Math.abs(nbY - myElev) < 0.05) return { kind: 'same', targetY: nbY + WATER_Y_OFF, isRiver: false };
          if (nbY < myElev - 0.05) return { kind: 'drop', targetY: nbY + WATER_Y_OFF, isRiver: false };
          return { kind: 'upper', targetY: nbY + WATER_Y_OFF, isRiver: false };
        }
        if (rdx === dx && rdz === dz) {
          // Looking into the ramp's LOW edge
          const nbY = nb.elevation;
          if (Math.abs(nbY - myElev) < 0.05) return { kind: 'same', targetY: nbY + WATER_Y_OFF, isRiver: false };
          if (nbY < myElev - 0.05) return { kind: 'drop', targetY: nbY + WATER_Y_OFF, isRiver: false };
          return { kind: 'upper', targetY: nbY + WATER_Y_OFF, isRiver: false };
        }
        // Perpendicular side wall of a ramp stays closed
        return { kind: 'none', targetY: myElev, isRiver: false };
      }
      if (Math.abs(nb.elevation - myElev) < 0.02) {
        return { kind: 'same', targetY: nb.topY + WATER_Y_OFF, isRiver: false };
      }
      if (nb.elevation > myElev + 0.05) {
        return { kind: 'upper', targetY: nb.topY + WATER_Y_OFF, isRiver: false };
      }
      if (nb.elevation < myElev - 0.05) {
        return { kind: 'drop', targetY: nb.topY + WATER_Y_OFF, isRiver: false };
      }
      return { kind: 'none', targetY: myElev, isRiver: false };
    };

    for (let gx = 0; gx < gridSize; gx++) {
      for (let gz = 0; gz < gridSize; gz++) {
        const tile = tiles[gx][gz];
        if (!tile.hasStream || tile.kind === 'water') continue;

        const { x, z } = toWorld(gx, gz);
        const bankHex = terrainHexForTile(this.theme, tile.kind, gx, gz);
        const rHash = hashCell(gx, gz);

        // === RAMP STREAM CHUTE (flows smoothly down sloped terrain ramps) ===
        if (tile.rampDir) {
          const [fx, fz] = tile.rampDir;
          // Right-hand perpendicular vector ensures (p x f) always points +Y
          const px = -fz;
          const pz = fx;
          const lowY = tile.elevation;
          const highY = rampHighOf(tile);
          const lowWaterY = lowY + WATER_Y_OFF;
          const highWaterY = highY + WATER_Y_OFF;
          const lowBedY = Math.max(0.08, lowY - STREAM_RECESS);
          const highBedY = Math.max(0.14, highY - STREAM_RECESS);
          const halfCh = TILE_HALF - BANK_M;
          const slopeLen = Math.hypot(TILE_HALF * 2, highY - lowY);
          const vSpan = Math.max(0.85, slopeLen / 0.56);

          const highRel = edgeRelation(gx, gz, fx, fz, highY);
          const lowRel = edgeRelation(gx, gz, -fx, -fz, lowY);
          const openHigh = highRel.kind === 'same' || highRel.kind === 'upper';
          const openLow = lowRel.kind === 'same' || lowRel.kind === 'upper' || lowRel.kind === 'drop';

          const sStart = openLow ? -TILE_HALF : -halfCh;
          const sEnd = openHigh ? TILE_HALF : halfCh;
          const tAt = (s: number) => Math.max(0, Math.min(1, (s + TILE_HALF) / (TILE_HALF * 2)));
          const waterYAt = (s: number) => lowWaterY + (highWaterY - lowWaterY) * tAt(s);
          const vAt = (s: number) => vSpan * tAt(s);

          // Main sloped animated water chute (V increases uphill -> scrolls downhill!)
          pushSlopedQuad(
            fallGeos,
            x,
            z,
            fx,
            fz,
            px,
            pz,
            sStart,
            waterYAt(sStart),
            sEnd,
            waterYAt(sEnd),
            -halfCh - 0.004,
            halfCh + 0.004,
            vAt(sStart),
            vAt(sEnd),
          );

          // Watertight tiny horizontal lips extending to ±0.506 so adjacent flat tiles meet with zero crack
          if (openHigh) {
            pushSlopedQuad(
              fallGeos,
              x,
              z,
              fx,
              fz,
              px,
              pz,
              TILE_HALF,
              highWaterY,
              0.506,
              highWaterY,
              -halfCh - 0.004,
              halfCh + 0.004,
              vSpan,
              vSpan + 0.03,
            );
          }
          if (openLow) {
            pushSlopedQuad(
              fallGeos,
              x,
              z,
              fx,
              fz,
              px,
              pz,
              -0.506,
              lowWaterY,
              -TILE_HALF,
              lowWaterY,
              -halfCh - 0.004,
              halfCh + 0.004,
              -0.03,
              0,
            );
          }

          // Two solid sloped earth curbs flush with the ramp edges (exact same BANK_M width as flat tiles)
          addSlopedBankPrism(
            detailGeos,
            x,
            z,
            fx,
            fz,
            px,
            pz,
            -TILE_HALF,
            TILE_HALF,
            halfCh,
            TILE_HALF,
            lowBedY,
            lowY,
            highBedY,
            highY,
            bankHex,
          );
          addSlopedBankPrism(
            detailGeos,
            x,
            z,
            fx,
            fz,
            px,
            pz,
            -TILE_HALF,
            TILE_HALF,
            -TILE_HALF,
            -halfCh,
            lowBedY,
            lowY,
            highBedY,
            highY,
            bankHex,
          );

          // Optional earth end-caps if the ramp stream starts or stops without connecting on that end
          if (!openHigh) {
            addSlopedBankPrism(
              detailGeos,
              x,
              z,
              fx,
              fz,
              px,
              pz,
              halfCh,
              TILE_HALF,
              -halfCh,
              halfCh,
              highBedY,
              highY,
              highBedY,
              highY,
              bankHex,
            );
          }
          if (!openLow) {
            addSlopedBankPrism(
              detailGeos,
              x,
              z,
              fx,
              fz,
              px,
              pz,
              -TILE_HALF,
              -halfCh,
              -halfCh,
              halfCh,
              lowBedY,
              lowY,
              lowBedY,
              lowY,
              bankHex,
            );
          }

          // Subtle foam accent lines at the crest transition and base splash of the chute
          const chW = halfCh * 2;
          const isZ = fz !== 0;
          if (openHigh) {
            colorizePush(
              foamGeos,
              new THREE.BoxGeometry(isZ ? chW * 0.92 : 0.042, 0.012, isZ ? 0.042 : chW * 0.92),
              0xeaf8f9,
              x + fx * (TILE_HALF - 0.018),
              highWaterY + 0.004,
              z + fz * (TILE_HALF - 0.018),
            );
          }
          if (openLow && lowRel.kind !== 'drop') {
            colorizePush(
              foamGeos,
              new THREE.BoxGeometry(isZ ? chW * 0.92 : 0.056, 0.012, isZ ? 0.056 : chW * 0.92),
              0xeaf8f9,
              x - fx * (TILE_HALF + 0.012),
              lowWaterY + 0.005,
              z - fz * (TILE_HALF + 0.012),
            );
          }

          // If the ramp's low edge ends above a river or lower cliff, add a vertical curtain down to it
          if (lowRel.kind === 'drop' && isWet(gx - fx, gz - fz)) {
            const topDropY = lowWaterY;
            const foamBotY = lowRel.targetY;
            const curtainBotY = lowRel.isRiver ? foamBotY - 0.025 : foamBotY;
            const dropH = Math.max(0.08, topDropY - curtainBotY);
            const midY = (topDropY + curtainBotY) * 0.5;
            const edgeX = x - fx * 0.506;
            const edgeZ = z - fz * 0.506;
            const fallGeo = new THREE.PlaneGeometry(chW, dropH, 1, 1);
            const uv = fallGeo.attributes.uv as THREE.BufferAttribute;
            for (let i = 0; i < uv.count; i++) {
              uv.setY(i, uv.getY(i) * Math.max(0.55, dropH / 0.56));
            }
            if (fz < 0) fallGeo.rotateY(0);
            else if (fz > 0) fallGeo.rotateY(Math.PI);
            else if (fx < 0) fallGeo.rotateY(Math.PI / 2);
            else if (fx > 0) fallGeo.rotateY(-Math.PI / 2);
            fallGeo.translate(edgeX, midY, edgeZ);
            fallGeos.push(fallGeo.index ? fallGeo.toNonIndexed() : fallGeo);

            colorizePush(
              foamGeos,
              new THREE.BoxGeometry(isZ ? chW : 0.044, 0.016, isZ ? 0.044 : chW),
              0xeaf8f9,
              x - fx * 0.486,
              topDropY - 0.002,
              z - fz * 0.486,
            );
            colorizePush(
              foamGeos,
              new THREE.BoxGeometry(isZ ? chW * 0.94 : 0.085, 0.014, isZ ? 0.085 : chW * 0.94),
              0xeaf8f9,
              x - fx * 0.525,
              foamBotY + 0.006,
              z - fz * 0.525,
            );
          }

          continue;
        }

        const rimY = tile.topY;
        const wy = rimY + WATER_Y_OFF;
        const bedY = rimY - STREAM_RECESS;
        const bankH = rimY - bedY;
        const waterDepth = Math.max(0.02, wy - bedY);

        // A side is open (no earth rim) if it connects to a same-level stream/ramp edge,
        // receives a waterfall from an upper stream, OR spills down to a lower wet tile!
        const relN = edgeRelation(gx, gz, 0, -1, tile.elevation);
        const relS = edgeRelation(gx, gz, 0, 1, tile.elevation);
        const relE = edgeRelation(gx, gz, 1, 0, tile.elevation);
        const relW = edgeRelation(gx, gz, -1, 0, tile.elevation);

        const dropN = relN.kind === 'drop';
        const dropS = relS.kind === 'drop';
        const dropE = relE.kind === 'drop';
        const dropW = relW.kind === 'drop';

        const openN = relN.kind !== 'none';
        const openS = relS.kind !== 'none';
        const openE = relE.kind !== 'none';
        const openW = relW.kind !== 'none';

        const isSameFlatStream = (nx: number, nz: number): boolean => {
          const nb = tiles[nx]?.[nz];
          return Boolean(
            nb &&
              nb.hasStream &&
              nb.kind !== 'water' &&
              !nb.rampDir &&
              Math.abs(nb.elevation - tile.elevation) < 0.02,
          );
        };

        const bankMidY = bedY + bankH * 0.5;
        const innerHalf = TILE_HALF - BANK_M; // 0.363 (exact inner face of straight banks!)
        const isLevel0Lagoon =
          tile.elevation <= 0.38 && !dropN && !dropS && !dropE && !dropW;
        const isWide = isLevel0Lagoon && ((tile.streamVariant ?? 0) % 2 === 1);

        // Exact water bounds: NEVER exceeds innerHalf on ANY dry side (zero cyan leak on outer walls!)
        // Only extends to TILE_SEAM (0.502) across shared open water-water seams, or 0.506 into waterfall curtains.
        const wMinX = openW ? x - (dropW ? 0.506 : TILE_SEAM) : x - innerHalf;
        const wMaxX = openE ? x + (dropE ? 0.506 : TILE_SEAM) : x + innerHalf;
        const wMinZ = openN ? z - (dropN ? 0.506 : TILE_SEAM) : z - innerHalf;
        const wMaxZ = openS ? z + (dropS ? 0.506 : TILE_SEAM) : z + innerHalf;

        // Convex outer rounded corners: strictly inside innerHalf, zero overlap with drop edges!
        // When "Margem Larga" is active on a corner tile, use ONE single wide rounded beach arc (CONV_WIDE_R)
        // instead of two pinched side lobes!
        const convNW = !openN && !openW;
        const convNE = !openN && !openE;
        const convSE = !openS && !openE;
        const convSW = !openS && !openW;
        const hasAnyConv = convNW || convNE || convSE || convSW;
        const rConv = isWide && hasAnyConv ? CONV_WIDE_R : CONV_R;
        const arcSegsConv = isWide && hasAnyConv ? 10 : ARC_SEGS;

        // Rounded inner corner capes:
        // 1) Flat bends & lagoons where BOTH adjacent sides are same-level flat streams AND diagonal is DRY (!isWet).
        //    (Prevents floating wedges on waterfall corners where the diagonal is actually wet at another elevation!)
        // 2) Waterfall outer cliff pillars where BOTH adjacent sides are drop edges AND diagonal is DRY & lower,
        //    capping the top of the dry cliff pillar smoothly instead of leaving a square cyan overhang!
        const shouldCornerCap = (sx: -1 | 1, sz: -1 | 1): boolean => {
          const diagTile = tiles[gx + sx]?.[gz + sz];
          const diagIsDry = !isWet(gx + sx, gz + sz);
          if (!diagIsDry) return false;
          const flatA = isSameFlatStream(gx + sx, gz);
          const flatB = isSameFlatStream(gx, gz + sz);
          if (flatA && flatB && !dropN && !dropS && !dropE && !dropW) {
            return true;
          }
          const dropA =
            (sx === -1 && dropW) || (sx === 1 && dropE);
          const dropB =
            (sz === -1 && dropN) || (sz === 1 && dropS);
          const diagLower = !diagTile || diagTile.elevation < tile.elevation - 0.05;
          return dropA && dropB && diagLower;
        };
        const concNW = shouldCornerCap(-1, -1);
        const concNE = shouldCornerCap(1, -1);
        const concSE = shouldCornerCap(1, 1);
        const concSW = shouldCornerCap(-1, 1);

        // Exact quarter-circle arcs (CW around tile center)
        const arcConvNW = convNW ? sampleCircleArc(wMinX + rConv, wMinZ + rConv, rConv, Math.PI, Math.PI * 1.5, arcSegsConv) : null;
        const arcConvNE = convNE ? sampleCircleArc(wMaxX - rConv, wMinZ + rConv, rConv, Math.PI * 1.5, Math.PI * 2, arcSegsConv) : null;
        const arcConvSE = convSE ? sampleCircleArc(wMaxX - rConv, wMaxZ - rConv, rConv, 0, Math.PI * 0.5, arcSegsConv) : null;
        const arcConvSW = convSW ? sampleCircleArc(wMinX + rConv, wMaxZ - rConv, rConv, Math.PI * 0.5, Math.PI, arcSegsConv) : null;

        // Inner corner arcs centered RIGHT AT the dry grid corner (x ± 0.5, z ± 0.5) with radius = 0.5 - innerHalf (0.137):
        // Creates a smooth rounded cape/tip hugging the corner, C1-tangent to BOTH neighboring straight banks!
        const concR = 0.5 - innerHalf;
        const arcConcNW = concNW ? sampleCircleArc(x - 0.5, z - 0.5, concR, Math.PI * 0.5, 0, ARC_SEGS) : null;
        const arcConcNE = concNE ? sampleCircleArc(x + 0.5, z - 0.5, concR, Math.PI, Math.PI * 0.5, ARC_SEGS) : null;
        const arcConcSE = concSE ? sampleCircleArc(x + 0.5, z + 0.5, concR, Math.PI * 1.5, Math.PI, ARC_SEGS) : null;
        const arcConcSW = concSW ? sampleCircleArc(x - 0.5, z + 0.5, concR, 0, -Math.PI * 0.5, ARC_SEGS) : null;

        // Build CW water contour strictly from exact corner/arc points
        const waterPts: [number, number][] = [];
        const pushPts = (arr: [number, number][]) => {
          for (const pt of arr) {
            const last = waterPts[waterPts.length - 1];
            if (!last || Math.hypot(last[0] - pt[0], last[1] - pt[1]) > 0.0005) waterPts.push(pt);
          }
        };
        if (arcConvNW) pushPts(arcConvNW);
        else if (arcConcNW) pushPts(arcConcNW);
        else pushPts([[wMinX, wMinZ]]);
        if (arcConvNE) pushPts(arcConvNE);
        else if (arcConcNE) pushPts(arcConcNE);
        else pushPts([[wMaxX, wMinZ]]);
        if (arcConvSE) pushPts(arcConvSE);
        else if (arcConcSE) pushPts(arcConcSE);
        else pushPts([[wMaxX, wMaxZ]]);
        if (arcConvSW) pushPts(arcConvSW);
        else if (arcConcSW) pushPts(arcConcSW);
        else pushPts([[wMinX, wMaxZ]]);

        // 1. Solid star-shaped water volume (zero earcut, zero cyan leaking outside banks!)
        const wGeo = buildStarWaterPrism(x, z, waterPts, waterDepth, wy);
        if (wGeo) waterGeos.push(wGeo);

        // 2. Solid 6-face BoxGeometry straight banks on EVERY dry side (100% opaque, zero missing walls!)
        if (!openN) {
          colorizePush(detailGeos, new THREE.BoxGeometry(TILE_HALF * 2, bankH, BANK_M), bankHex, x, bankMidY, z - TILE_HALF + BANK_M * 0.5);
        }
        if (!openS) {
          colorizePush(detailGeos, new THREE.BoxGeometry(TILE_HALF * 2, bankH, BANK_M), bankHex, x, bankMidY, z + TILE_HALF - BANK_M * 0.5);
        }
        if (!openW) {
          colorizePush(detailGeos, new THREE.BoxGeometry(BANK_M, bankH, TILE_HALF * 2), bankHex, x - TILE_HALF + BANK_M * 0.5, bankMidY, z);
        }
        if (!openE) {
          colorizePush(detailGeos, new THREE.BoxGeometry(BANK_M, bankH, TILE_HALF * 2), bankHex, x + TILE_HALF - BANK_M * 0.5, bankMidY, z);
        }

        // 3. Solid convex corner wedges tucked strictly inside [±innerHalf] (behind BoxGeometry banks!)
        const pushGeo = (geo: THREE.BufferGeometry | null) => { if (geo) detailGeos.push(geo); };
        if (arcConvNW) pushGeo(buildBankCornerFan([wMinX, wMinZ], arcConvNW, bankH, rimY, bankHex));
        if (arcConvNE) pushGeo(buildBankCornerFan([wMaxX, wMinZ], arcConvNE, bankH, rimY, bankHex));
        if (arcConvSE) pushGeo(buildBankCornerFan([wMaxX, wMaxZ], arcConvSE, bankH, rimY, bankHex));
        if (arcConvSW) pushGeo(buildBankCornerFan([wMinX, wMaxZ], arcConvSW, bankH, rimY, bankHex));

        // 4. Solid rounded inner corner capes (centered at dry grid corner, seals ±0.501 pinhole cleanly!)
        const cPin = 0.501;
        if (arcConcNW) pushGeo(buildBankCornerFan([x - cPin, z - cPin], [[x - cPin, z - innerHalf], ...arcConcNW, [x - innerHalf, z - cPin]], bankH, rimY, bankHex));
        if (arcConcNE) pushGeo(buildBankCornerFan([x + cPin, z - cPin], [[x + innerHalf, z - cPin], ...arcConcNE, [x + cPin, z - innerHalf]], bankH, rimY, bankHex));
        if (arcConcSE) pushGeo(buildBankCornerFan([x + cPin, z + cPin], [[x + cPin, z + innerHalf], ...arcConcSE, [x + innerHalf, z + cPin]], bankH, rimY, bankHex));
        if (arcConcSW) pushGeo(buildBankCornerFan([x - cPin, z + cPin], [[x - innerHalf, z + cPin], ...arcConcSW, [x - cPin, z + innerHalf]], bankH, rimY, bankHex));

        // 4b. Self-contained smooth beach ledge ("Margem Larga") on STRAIGHT single-edge tiles only!
        // (Corner tiles already got a single generous smooth rounded curve CONV_WIDE_R = 0.34 — zero double lobes!)
        const LEDGE_EXT = 0.14;
        if (isWide && !hasAnyConv) {
          const pushSmoothBeach = (
            side: 'N' | 'S' | 'W' | 'E',
            startOff: number,
            endOff: number,
            maxDepth: number,
          ) => {
            if (endOff - startOff < 0.12) return;
            const segs = 12;
            const pts: [number, number][] = [];
            for (let i = 0; i <= segs; i++) {
              const u = i / segs;
              const along = startOff + (endOff - startOff) * u;
              const d = maxDepth * Math.pow(Math.sin(u * Math.PI), 1.25);
              if (side === 'N') pts.push([x + along, z - innerHalf + d]);
              else if (side === 'S') pts.push([x + along, z + innerHalf - d]);
              else if (side === 'W') pts.push([x - innerHalf + d, z + along]);
              else pts.push([x + innerHalf - d, z + along]);
            }
            const basePt: [number, number] =
              side === 'N'
                ? [x + (startOff + endOff) * 0.5, z - innerHalf - 0.01]
                : side === 'S'
                  ? [x + (startOff + endOff) * 0.5, z + innerHalf + 0.01]
                  : side === 'W'
                    ? [x - innerHalf - 0.01, z + (startOff + endOff) * 0.5]
                    : [x + innerHalf + 0.01, z + (startOff + endOff) * 0.5];
            pushGeo(buildBankCornerFan(basePt, pts, bankH, rimY, bankHex));
          };

          if (!openN) pushSmoothBeach('N', -0.4, 0.4, LEDGE_EXT);
          if (!openS) pushSmoothBeach('S', -0.4, 0.4, LEDGE_EXT);
          if (!openW) pushSmoothBeach('W', -0.4, 0.4, LEDGE_EXT);
          if (!openE) pushSmoothBeach('E', -0.4, 0.4, LEDGE_EXT);
        }

        // Record dry-bank anchor spots (left, center & right along every straight bank, plus corners!)
        const anchors: StreamBankAnchor[] = [];
        const closedCount = (!openN ? 1 : 0) + (!openS ? 1 : 0) + (!openE ? 1 : 0) + (!openW ? 1 : 0);
        const midBand = isWide ? BANK_M + LEDGE_EXT * 0.85 : BANK_M;
        const sideBand = isWide ? BANK_M + LEDGE_EXT * 0.35 : BANK_M;
        const pushSideAnchors = (side: 'N' | 'S' | 'E' | 'W', skipNeg: boolean, skipPos: boolean) => {
          const isWideSide = isWide || closedCount >= 2;
          const offs: [number, number][] = [[0, midBand]];
          if (!skipNeg) offs.push([-0.28, sideBand]);
          if (!skipPos) offs.push([0.28, sideBand]);
          for (const [along, band] of offs) {
            const dist = TILE_HALF - band * 0.5;
            if (side === 'N') anchors.push({ ox: along, oz: -dist, nx: 0, nz: 1, bankWidth: band, isWide: isWideSide && along === 0 });
            else if (side === 'S') anchors.push({ ox: along, oz: dist, nx: 0, nz: -1, bankWidth: band, isWide: isWideSide && along === 0 });
            else if (side === 'E') anchors.push({ ox: dist, oz: along, nx: -1, nz: 0, bankWidth: band, isWide: isWideSide && along === 0 });
            else anchors.push({ ox: -dist, oz: along, nx: 1, nz: 0, bankWidth: band, isWide: isWideSide && along === 0 });
          }
        };
        if (!openN) pushSideAnchors('N', convNW, convNE);
        if (!openS) pushSideAnchors('S', convSW, convSE);
        if (!openE) pushSideAnchors('E', convNE, convSE);
        if (!openW) pushSideAnchors('W', convNW, convSW);
        if (convNW) anchors.push({ ox: -0.34, oz: -0.34, nx: 0.707, nz: 0.707, bankWidth: 0.24, isWide: true });
        if (convNE) anchors.push({ ox: 0.34, oz: -0.34, nx: -0.707, nz: 0.707, bankWidth: 0.24, isWide: true });
        if (convSE) anchors.push({ ox: 0.34, oz: 0.34, nx: -0.707, nz: -0.707, bankWidth: 0.24, isWide: true });
        if (convSW) anchors.push({ ox: -0.34, oz: 0.34, nx: 0.707, nz: -0.707, bankWidth: 0.24, isWide: true });
        if (anchors.length > 0) this.bankAnchors.set(`${gx},${gz}`, anchors);

        // 5. Edge-aligned waterfall curtains sized EXACTLY to the open channel span between earth banks!
        const drops: { key: 'N' | 'S' | 'E' | 'W'; dx: number; dz: number; rel: { targetY: number; isRiver: boolean } }[] = [];
        if (dropN) drops.push({ key: 'N', dx: 0, dz: -1, rel: relN });
        if (dropS) drops.push({ key: 'S', dx: 0, dz: 1, rel: relS });
        if (dropE) drops.push({ key: 'E', dx: 1, dz: 0, rel: relE });
        if (dropW) drops.push({ key: 'W', dx: -1, dz: 0, rel: relW });

        for (const d of drops) {
          const isZ = d.key === 'N' || d.key === 'S';
          const rx = gx + d.dx;
          const rz = gz + d.dz;
          const recv = tiles[rx]?.[rz];
          const centerAlong = isZ ? x : z;

          // Side-by-side waterfalls over open water extend to TILE_SEAM (0.502) so they fuse into one wide curtain!
          let spanMin = centerAlong - TILE_SEAM;
          let spanMax = centerAlong + TILE_SEAM;
          const hasPerpClosed = (sideDx: number, sideDz: number): boolean => {
            const upSide = edgeRelation(gx, gz, sideDx, sideDz, tile.elevation).kind === 'none';
            const recvSideTile = tiles[rx + sideDx]?.[rz + sideDz];
            const recvIsDry =
              recv &&
              recv.kind !== 'water' &&
              (!recvSideTile || (!recvSideTile.hasStream && recvSideTile.kind !== 'water'));
            const recvIsRampSide = Boolean(
              recvSideTile &&
                recvSideTile.hasStream &&
                recvSideTile.rampDir &&
                recvSideTile.rampDir[0] * sideDx + recvSideTile.rampDir[1] * sideDz === 0,
            );
            return upSide || Boolean(recvIsDry) || recvIsRampSide;
          };
          if (isZ) {
            if (hasPerpClosed(-1, 0)) spanMin = centerAlong - TILE_HALF + BANK_M;
            if (hasPerpClosed(1, 0)) spanMax = centerAlong + TILE_HALF - BANK_M;
          } else {
            if (hasPerpClosed(0, -1)) spanMin = centerAlong - TILE_HALF + BANK_M;
            if (hasPerpClosed(0, 1)) spanMax = centerAlong + TILE_HALF - BANK_M;
          }

          const fallW = Math.max(0.2, spanMax - spanMin);
          const fallMidAlong = (spanMin + spanMax) * 0.5;

          const topDropY = wy;
          const botDropY = d.rel.targetY;
          const curtainBotY = d.rel.isRiver ? botDropY - 0.025 : botDropY;
          const dropH = Math.max(0.08, topDropY - curtainBotY);
          const midY = (topDropY + curtainBotY) * 0.5;
          const edgeOffset = 0.506;
          const fx = isZ ? fallMidAlong : x + d.dx * edgeOffset;
          const fz = isZ ? z + d.dz * edgeOffset : fallMidAlong;

          const fallGeo = new THREE.PlaneGeometry(fallW, dropH, 1, 1);
          const uv = fallGeo.attributes.uv as THREE.BufferAttribute;
          for (let i = 0; i < uv.count; i++) {
            uv.setY(i, uv.getY(i) * Math.max(0.55, dropH / 0.56));
          }
          if (d.key === 'N') fallGeo.rotateY(Math.PI);
          else if (d.key === 'E') fallGeo.rotateY(Math.PI / 2);
          else if (d.key === 'W') fallGeo.rotateY(-Math.PI / 2);
          fallGeo.translate(fx, midY, fz);
          fallGeos.push(fallGeo.index ? fallGeo.toNonIndexed() : fallGeo);

          // Soft crest foam lip flush across top spill edge
          colorizePush(
            foamGeos,
            new THREE.BoxGeometry(
              isZ ? fallW : 0.044,
              0.016,
              isZ ? 0.044 : fallW,
            ),
            0xeaf8f9,
            isZ ? fallMidAlong : x + d.dx * 0.486,
            topDropY - 0.002,
            isZ ? z + d.dz * 0.486 : fallMidAlong,
          );

          // Clean edge-aligned base splash foam band right on the receiving water surface
          colorizePush(
            foamGeos,
            new THREE.BoxGeometry(
              isZ ? fallW * 0.94 : 0.085,
              0.014,
              isZ ? 0.085 : fallW * 0.94,
            ),
            0xeaf8f9,
            isZ ? fallMidAlong : x + d.dx * 0.525,
            botDropY + 0.006,
            isZ ? z + d.dz * 0.525 : fallMidAlong,
          );
          // Delicate secondary ripple strip slightly ahead
          colorizePush(
            foamGeos,
            new THREE.BoxGeometry(
              isZ ? fallW * 0.64 : 0.044,
              0.01,
              isZ ? 0.044 : fallW * 0.64,
            ),
            0xd5f0f3,
            isZ ? fallMidAlong : x + d.dx * 0.595,
            botDropY + 0.004,
            isZ ? z + d.dz * 0.595 : fallMidAlong,
          );
        }

        // 6. Very sparse, organic pebbles/moss resting cleanly ON TOP of dry earth banks
        // (never inside foam, never floating over cove water, and never under a road or track!)
        if (!this.isSurfaceOccupied(gx, gz) && anchors.length > 0) {
          const edgeAnchors = anchors.filter((a) => Math.abs(a.nx) === 1 || Math.abs(a.nz) === 1);
          // Lower probability (~16%) so many stream tiles remain clean & uncluttered
          if (edgeAnchors.length > 0 && rHash < 0.16) {
            const pick = edgeAnchors[Math.floor(hashCell(gx + 11, gz + 5) * edgeAnchors.length)];
            const hAlong = hashCell(gx + 3, gz + 17);
            const hAcross = hashCell(gx + 23, gz + 41);
            const hSize = hashCell(gx + 7, gz + 29);
            const hCol = hashCell(gx + 19, gz + 53);
            const hRot = hashCell(gx + 31, gz + 13);
            const hShape = hashCell(gx + 43, gz + 61);
            const hExtra = hashCell(gx + 59, gz + 37);

            const isVert = Math.abs(pick.nx) === 1;
            const maxSpread = pick.bankWidth >= 0.12 ? 0.44 : 0.24;
            const along = (hAlong - 0.5) * maxSpread;
            const px = x + pick.ox + (isVert ? 0 : along);
            const pz = z + pick.oz + (isVert ? along : 0);
            const pr = Math.min(pick.bankWidth * 0.34, 0.022 + hSize * 0.022);
            if (pr >= 0.015) {
              colorizePush(
                detailGeos,
                new THREE.DodecahedronGeometry(pr, 0),
                hCol < 0.5 ? pal.pebbleA : pal.pebbleB,
                px,
                rimY + pr * 0.34,
                pz,
                hRot * 0.45,
                hRot * Math.PI * 2,
                hShape * 0.35,
                0.88 + hShape * 0.55,
                0.44 + hSize * 0.28,
                0.78 + hAcross * 0.42,
              );
              // Occasional tiny companion pebble beside the main stone
              if (hExtra < 0.36) {
                const sideShift = (hExtra < 0.18 ? 1 : -1) * (pr * 1.45 + 0.014);
                const pr2 = pr * (0.52 + hAcross * 0.28);
                colorizePush(
                  detailGeos,
                  new THREE.DodecahedronGeometry(pr2, 0),
                  hCol < 0.5 ? pal.pebbleB : pal.pebbleA,
                  px + (isVert ? 0 : sideShift),
                  rimY + pr2 * 0.34,
                  pz + (isVert ? sideShift : 0),
                  0.15,
                  hAlong * Math.PI * 2,
                  0.2,
                  1.05,
                  0.55,
                  0.9,
                );
              } else if (hExtra > 0.72) {
                // Occasional small moss/grass tuft on the bank
                colorizePush(
                  detailGeos,
                  new THREE.IcosahedronGeometry(Math.min(0.028, pr * 0.9), 0),
                  pal.moss,
                  px - pick.nx * 0.015,
                  rimY + 0.01,
                  pz - pick.nz * 0.015,
                  0,
                  hRot * 3,
                  0,
                  1.2,
                  0.48,
                  0.95,
                );
              }
            }
          }
        }
      }
    }

    if (detailGeos.length > 0) {
      const merged = mergeGeometries(detailGeos, false);
      for (const g of detailGeos) g.dispose();
      if (merged) {
        this.detailMesh = new THREE.Mesh(merged, this.detailMat);
        this.detailMesh.receiveShadow = true;
        this.detailMesh.castShadow = false;
        this.group.add(this.detailMesh);
      }
    }
    if (waterGeos.length > 0) {
      const merged = mergeGeometries(waterGeos, false);
      for (const g of waterGeos) g.dispose();
      if (merged) {
        this.waterMesh = new THREE.Mesh(merged, this.waterMat);
        this.waterMesh.receiveShadow = true;
        this.group.add(this.waterMesh);
      }
    }
    if (fallGeos.length > 0) {
      const merged = mergeGeometries(fallGeos, false);
      for (const g of fallGeos) g.dispose();
      if (merged) {
        this.waterfallMesh = new THREE.Mesh(merged, this.waterfallMat);
        this.waterfallMesh.receiveShadow = true;
        this.group.add(this.waterfallMesh);
        this.hasWaterfalls = true;
      }
    }
    if (foamGeos.length > 0) {
      const merged = mergeGeometries(foamGeos, false);
      for (const g of foamGeos) g.dispose();
      if (merged) {
        merged.computeVertexNormals();
        this.foamMesh = new THREE.Mesh(merged, this.foamMat);
        this.foamMesh.receiveShadow = true;
        this.group.add(this.foamMesh);
      }
    }
  }
}
