import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type ViaductPartKind = 'abutment' | 'span' | 'pier';

// Cozy stone & brick palette matching the High Railway Viaduct sheet
const MATS = {
  stone: new THREE.MeshStandardMaterial({ color: 0xa69d90, roughness: 0.9, flatShading: true }),
  stoneLight: new THREE.MeshStandardMaterial({ color: 0xc9c0b2, roughness: 0.88, flatShading: true }),
  stoneDark: new THREE.MeshStandardMaterial({ color: 0x7e766b, roughness: 0.92, flatShading: true }),
  brick: new THREE.MeshStandardMaterial({ color: 0xb35d46, roughness: 0.84, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0x875f3e, roughness: 0.88, flatShading: true }),
  iron: new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.55, metalness: 0.45, flatShading: true }),
  glow: new THREE.MeshStandardMaterial({
    color: 0xffe4a1,
    emissive: 0xffb347,
    emissiveIntensity: 1.15,
    roughness: 0.3,
  }),
};

export const VIADUCT_MATERIALS = MATS;

type MatKey = keyof typeof MATS;

interface CachedMeshData {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  castShadow: boolean;
}

const spanCache = new Map<string, CachedMeshData[]>();

type PushFn = (
  key: MatKey,
  geo: THREE.BufferGeometry,
  pos?: [number, number, number],
  rot?: [number, number, number],
  scale?: [number, number, number],
) => void;

function createCollector() {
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

  const build = (): CachedMeshData[] => {
    const parts: CachedMeshData[] = [];
    for (const [key, geos] of buckets.entries()) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      merged.computeVertexNormals();
      parts.push({
        geometry: merged,
        material: MATS[key],
        castShadow: key !== 'glow',
      });
    }
    return parts;
  };

  return { push, build };
}

function instantiateCached(parts: CachedMeshData[]): THREE.Group {
  const group = new THREE.Group();
  for (const part of parts) {
    const mesh = new THREE.Mesh(part.geometry, part.material);
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = true;
    mesh.userData.sharedGeo = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Adds the continuous top limestone deck, recessed ballast bed, cornice ledges,
 * and wooden post-and-rail safety railings along Z (length = 1.0 tile).
 */
function addDeckAndRailings(push: PushFn, withLanterns = false, omitRailings = false): void {
  // Solid stone deck slab (top sits right at y = 0.0 so track rails rest cleanly at y = 0.025)
  push('stone', new THREE.BoxGeometry(0.90, 0.10, 1.0), [0, -0.05, 0]);
  // Subtle paler stone cornice band projecting slightly on both sides
  push('stoneLight', new THREE.BoxGeometry(0.98, 0.048, 1.0), [0, -0.005, 0]);
  // Dark under-cornice shadow lip
  push('stoneDark', new THREE.BoxGeometry(0.92, 0.024, 1.0), [0, -0.042, 0]);

  if (omitRailings) return;

  // Wooden safety railings on both sides (+/- X)
  for (const sx of [-0.45, 0.45]) {
    // Upper & middle horizontal rails
    push('wood', new THREE.BoxGeometry(0.026, 0.024, 1.0), [sx, 0.145, 0]);
    push('wood', new THREE.BoxGeometry(0.022, 0.018, 1.0), [sx, 0.088, 0]);
    // Posts evenly spaced along tile (at z = -0.36, 0, +0.36)
    for (const pz of [-0.36, 0, 0.36]) {
      push('wood', new THREE.BoxGeometry(0.036, 0.165, 0.036), [sx, 0.082, pz]);
      push('stoneLight', new THREE.BoxGeometry(0.052, 0.022, 0.052), [sx, 0.011, pz]);
    }
  }

  // Optional cozy tall iron lantern post with warm glowing bulb
  if (withLanterns) {
    for (const sx of [-0.45, 0.45]) {
      const zPos = 0.0;
      push('iron', new THREE.BoxGeometry(0.024, 0.28, 0.024), [sx, 0.28, zPos]);
      // Little inward bracket arm
      const inward = sx > 0 ? -1 : 1;
      push('iron', new THREE.BoxGeometry(0.095, 0.018, 0.018), [sx + inward * 0.042, 0.405, zPos]);
      // Hanging lantern cap + glowing glass + base
      const lx = sx + inward * 0.082;
      push('iron', new THREE.CylinderGeometry(0.0, 0.046, 0.036, 4), [lx, 0.382, zPos], [0, Math.PI / 4, 0]);
      push('glow', new THREE.BoxGeometry(0.046, 0.056, 0.046), [lx, 0.34, zPos]);
      push('iron', new THREE.BoxGeometry(0.052, 0.014, 0.052), [lx, 0.308, zPos]);
    }
  }
}

/**
 * Adds a wide, graceful stone arch vault spanning almost the entire tile (`z = -0.47 .. +0.47`)
 * so the brick arch lands flush on adjacent pier collars with ZERO step or gap.
 */
function addFullArchVault(push: PushFn, archDrop: number): void {
  const halfLen = 0.5;
  const wallDepth = 0.80;
  const archR = 0.46;
  const brickOuterR = 0.495;
  const topY = -0.09;
  const bottomY = -archDrop;

  // Stone spandrel wall cutout starts at brickOuterR -> zero overlap / zero Z-fighting!
  const spandrel = new THREE.Shape();
  spandrel.moveTo(-halfLen, bottomY);
  spandrel.lineTo(-halfLen, topY);
  spandrel.lineTo(halfLen, topY);
  spandrel.lineTo(halfLen, bottomY);
  spandrel.lineTo(brickOuterR, bottomY);
  spandrel.absarc(0, bottomY, brickOuterR, 0, Math.PI, false);
  spandrel.lineTo(-halfLen, bottomY);

  const spandrelGeo = new THREE.ExtrudeGeometry(spandrel, {
    depth: wallDepth,
    bevelEnabled: false,
    curveSegments: 16,
  });
  spandrelGeo.translate(0, 0, -wallDepth * 0.5);
  spandrelGeo.rotateY(Math.PI / 2);
  push('stone', spandrelGeo);

  // Solid terracotta brick inner arch vault (slightly proud on both facades for crisp architectural depth)
  const ringDepth = 0.84;
  const ring = new THREE.Shape();
  ring.absarc(0, bottomY, brickOuterR + 0.004, 0, Math.PI, false);
  ring.lineTo(-archR, bottomY);
  ring.absarc(0, bottomY, archR, Math.PI, 0, true);
  ring.lineTo(brickOuterR + 0.004, bottomY);

  const ringGeo = new THREE.ExtrudeGeometry(ring, {
    depth: ringDepth,
    bevelEnabled: false,
    curveSegments: 16,
  });
  ringGeo.translate(0, 0, -ringDepth * 0.5);
  ringGeo.rotateY(Math.PI / 2);
  push('brick', ringGeo);

  // Light-stone keystone block crowning both facades
  for (const sx of [-0.422, 0.422]) {
    push('stoneLight', new THREE.BoxGeometry(0.036, 0.088, 0.086), [sx, bottomY + archR + 0.025, 0]);
  }
}

/**
 * Deck + wooden safety railings ONLY (used for span tiles whose continuous arch vault
 * is generated once across the entire clear distance between adjacent piers).
 */
export function createViaductDeckOnly(withLanterns = false, omitRailings = false): THREE.Group {
  const key = `deck:${withLanterns ? 1 : 0}:${omitRailings ? 1 : 0}`;
  let cached = spanCache.get(key);
  if (!cached) {
    const { push, build } = createCollector();
    addDeckAndRailings(push, withLanterns && !omitRailings, omitRailings);
    cached = build();
    spanCache.set(key, cached);
  }
  return instantiateCached(cached);
}

/**
 * Generates ONE continuous, seamless stone + terracotta brick arch vault stretching
 * EXACTLY from one pier face (`-openingLen / 2`) to the next (`+openingLen / 2`).
 * Handles any span width (1, 2, 3+ tiles) with zero gaps, zero teeth, and zero Z-fighting!
 */
export function createViaductContinuousArch(openingLen: number): THREE.Group {
  const { push, build } = createCollector();
  const halfLen = Math.max(0.28, openingLen * 0.5);
  const topY = -0.09;
  // High graceful arch springline so trains clear cleanly right up to the flanking columns/piers
  const springY = -0.38;
  const archRise = Math.min(0.24, Math.max(0.18, halfLen * 0.22));
  const wallDepth = 0.80;
  const brickThick = 0.048;
  const segs = Math.max(12, Math.round(openingLen * 10));

  // Stone spandrel wall above the continuous elliptical arch (starts at outer brick edge!)
  const spandrel = new THREE.Shape();
  spandrel.moveTo(-halfLen, springY);
  spandrel.lineTo(-halfLen, topY);
  spandrel.lineTo(halfLen, topY);
  spandrel.lineTo(halfLen, springY);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    const x = Math.cos(a) * halfLen;
    const y = springY + Math.sin(a) * (archRise + brickThick);
    spandrel.lineTo(x, Math.min(topY - 0.004, y));
  }
  spandrel.closePath();

  const spandrelGeo = new THREE.ExtrudeGeometry(spandrel, {
    depth: wallDepth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  spandrelGeo.translate(0, 0, -wallDepth * 0.5);
  spandrelGeo.rotateY(Math.PI / 2);
  push('stone', spandrelGeo);

  // Solid terracotta brick inner arch vault (proud by 0.02 on each side, zero Z-fighting!)
  const ringDepth = 0.84;
  const ring = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    const x = Math.cos(a) * halfLen;
    const y = Math.min(topY - 0.002, springY + Math.sin(a) * (archRise + brickThick + 0.004));
    if (i === 0) ring.moveTo(x, y);
    else ring.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = (i / segs) * Math.PI;
    const innerR = Math.max(0.18, halfLen - brickThick * 0.65);
    const x = Math.cos(a) * innerR;
    const y = springY + Math.sin(a) * archRise;
    ring.lineTo(x, y);
  }
  ring.closePath();

  const ringGeo = new THREE.ExtrudeGeometry(ring, {
    depth: ringDepth,
    bevelEnabled: false,
    curveSegments: 1,
  });
  ringGeo.translate(0, 0, -ringDepth * 0.5);
  ringGeo.rotateY(Math.PI / 2);
  push('brick', ringGeo);

  // Subtle light-stone keystone crowning the center of the continuous arch
  for (const sx of [-0.422, 0.422]) {
    push('stoneLight', new THREE.BoxGeometry(0.036, 0.088, 0.09), [sx, springY + archRise + 0.032, 0]);
  }

  return instantiateCached(build());
}

/**
 * 1. CONTINUOUS ARCH SPAN TILE (legacy single-tile helper)
 * Local y = 0 is the deck top surface where the track sits.
 */
export function createViaductSpan(withLanterns = true): THREE.Group {
  const key = `span:${withLanterns ? 1 : 0}`;
  let cached = spanCache.get(key);
  if (!cached) {
    const { push, build } = createCollector();
    addDeckAndRailings(push, withLanterns);
    addFullArchVault(push, 0.54);
    cached = build();
    spanCache.set(key, cached);
  }
  return instantiateCached(cached);
}

/**
 * 2. START / END ABUTMENT TILE
 * Solid masonry cliff buttress spanning from `-Z` (cliff / tunnel face at -0.5)
 * to a clean flat springer face at `z = +0.21` (matching `pier` collar height `springY = -0.54`)
 * so `createViaductContinuousArch` lands 100% flush with zero seam or mismatched half-arch.
 */
export function createViaductAbutment(
  dropHeight = 1.25,
  withLanterns = false,
  hasUnderpass = false,
  omitRailings = false,
): THREE.Group {
  const key = `abut4:${Math.round(dropHeight * 100)}:${withLanterns ? 1 : 0}:${hasUnderpass ? 1 : 0}:${omitRailings ? 1 : 0}`;
  let cached = spanCache.get(key);
  if (!cached) {
    const { push, build } = createCollector();
    addDeckAndRailings(push, withLanterns && !omitRailings, omitRailings);

    const h = Math.max(0.72, dropHeight);
    const topY = -0.09;
    const botY = -h;
    const collarY = -0.54;
    const frontZ = 0.21;
    const backZ = -0.5;
    const depth = frontZ - backZ; // 0.71
    const midZ = (frontZ + backZ) * 0.5; // -0.145
    const wallH = Math.abs(topY - botY);
    const midY = (topY + botY) * 0.5;

    if (hasUnderpass) {
      // Open 4 slender corner columns centered around (0, 0) -> clear 0.64 opening in BOTH X and Z!
      for (const sx of [-0.38, 0.38]) {
        for (const sz of [-0.38, 0.38]) {
          push('stone', new THREE.BoxGeometry(0.12, wallH, 0.12), [sx, midY, sz]);
          push('stoneLight', new THREE.BoxGeometry(0.14, 0.06, 0.14), [sx, topY - 0.03, sz]);
          push('stoneDark', new THREE.BoxGeometry(0.15, 0.06, 0.15), [sx, botY + 0.03, sz]);
        }
      }
      cached = build();
      spanCache.set(key, cached);
      return instantiateCached(cached);
    } else {
      // Solid masonry buttress body hugging the cliff (-Z) with flat face toward the valley (+Z)
      push('stone', new THREE.BoxGeometry(0.8, wallH, depth), [0, midY, midZ]);
      push('stoneLight', new THREE.BoxGeometry(0.92, 0.072, depth + 0.06), [0, collarY - 0.02, midZ + 0.02]);
      push('stoneDark', new THREE.BoxGeometry(0.86, 0.032, depth + 0.02), [0, collarY - 0.068, midZ + 0.01]);
      push('brick', new THREE.BoxGeometry(0.835, 0.055, depth - 0.04), [0, collarY - 0.112, midZ]);
      for (const sx of [-0.28, 0.28]) {
        push('stoneDark', new THREE.BoxGeometry(0.28, 0.085, depth + 0.1), [sx, botY + 0.042, midZ + 0.02]);
        push('stoneLight', new THREE.BoxGeometry(0.24, 0.05, depth + 0.06), [sx, botY + 0.108, midZ + 0.01]);
      }
    }

    // Corner light-stone pilasters / quoins on front (+Z) and back (-Z)
    const pilH = Math.max(0.24, wallH - 0.08);
    for (const sx of [-0.39, 0.39]) {
      push('stoneLight', new THREE.BoxGeometry(0.09, pilH, 0.1), [sx, midY, frontZ - 0.02]);
      push('stoneLight', new THREE.BoxGeometry(0.09, pilH, 0.1), [sx, midY, backZ + 0.04]);
    }

    cached = build();
    spanCache.set(key, cached);
  }
  return instantiateCached(cached);
}

/**
 * 3. TALL STONE ARCH PIER TILE — airy, slender stone column stretching dynamically down to `dropHeight`.
 * Features projecting springer collar, corner light-stone quoins, transverse pedestrian archway
 * (zero Z-fighting!), wide footings, and an optional cute maintenance ladder & landing.
 */
export function createViaductPier(
  dropHeight = 1.25,
  withLanterns = true,
  withLadder = false,
  isCorner = false,
  openEdgeDirs?: { dx: number; dz: number }[],
  underpassAxisRotY?: number,
  omitRailings = false,
): THREE.Group {
  const { push, build } = createCollector();
  if (isCorner) {
    // Solid corner stone deck + wooden railings strictly along unconnected outer curve edges
    push('stone', new THREE.BoxGeometry(0.92, 0.1, 0.92), [0, -0.05, 0]);
    push('stoneLight', new THREE.BoxGeometry(0.98, 0.048, 0.98), [0, -0.005, 0]);
    push('stoneDark', new THREE.BoxGeometry(0.94, 0.024, 0.94), [0, -0.042, 0]);

    if (openEdgeDirs && openEdgeDirs.length > 0 && !omitRailings) {
      for (const d of openEdgeDirs) {
        const ry = Math.atan2(d.dx, d.dz);
        const ex = d.dx * 0.45;
        const ez = d.dz * 0.45;
        push('wood', new THREE.BoxGeometry(0.94, 0.024, 0.026), [ex, 0.145, ez], [0, ry, 0]);
        push('wood', new THREE.BoxGeometry(0.94, 0.018, 0.022), [ex, 0.088, ez], [0, ry, 0]);
        for (const tx of [-0.36, 0, 0.36]) {
          const px = ex + Math.cos(ry) * tx;
          const pz = ez - Math.sin(ry) * tx;
          push('wood', new THREE.BoxGeometry(0.036, 0.165, 0.036), [px, 0.082, pz]);
          push('stoneLight', new THREE.BoxGeometry(0.052, 0.022, 0.052), [px, 0.011, pz]);
        }
      }
      // Cozy lantern post on outer curve corner ONLY when nothing sits overhead
      if (withLanterns && openEdgeDirs.length === 2) {
        const lx = (openEdgeDirs[0].dx + openEdgeDirs[1].dx) * 0.44;
        const lz = (openEdgeDirs[0].dz + openEdgeDirs[1].dz) * 0.44;
        push('iron', new THREE.BoxGeometry(0.024, 0.28, 0.024), [lx, 0.28, lz]);
        push('iron', new THREE.CylinderGeometry(0.0, 0.046, 0.036, 4), [lx, 0.43, lz], [0, Math.PI / 4, 0]);
        push('glow', new THREE.BoxGeometry(0.046, 0.056, 0.046), [lx, 0.388, lz]);
        push('iron', new THREE.BoxGeometry(0.052, 0.014, 0.052), [lx, 0.356, lz]);
      }
    }
  } else {
    addDeckAndRailings(push, withLanterns && !omitRailings, omitRailings);
  }

  const h = Math.max(0.76, dropHeight);
  const topY = -0.09;
  const botY = -h;
  const shaftW = 0.80;
  const shaftD = isCorner ? 0.80 : 0.42;
  const collarY = -0.54;

  // When ANY track passes underneath (straight, perpendicular, parallel, or corner),
  // use 4 crisp open corner columns at (±0.38, ±0.38) -> clear 0.64 opening in BOTH X and Z!
  if (underpassAxisRotY !== undefined) {
    const pilH = Math.abs(topY - botY);
    const midY = (topY + botY) * 0.5;
    for (const sx of [-0.38, 0.38]) {
      for (const sz of [-0.38, 0.38]) {
        push('stone', new THREE.BoxGeometry(0.12, pilH, 0.12), [sx, midY, sz]);
        push('stoneLight', new THREE.BoxGeometry(0.14, 0.06, 0.14), [sx, topY - 0.03, sz]);
        push('stoneDark', new THREE.BoxGeometry(0.15, 0.06, 0.15), [sx, botY + 0.03, sz]);
      }
    }
    return instantiateCached(build());
  }

  // Slender upper pier head matching `shaftD` (never blocks adjacent span/abutment arches!)
  push('stone', new THREE.BoxGeometry(0.80, Math.abs(topY - collarY) + 0.02, shaftD), [0, (topY + collarY) * 0.5, 0]);
  push('stoneDark', new THREE.BoxGeometry(0.84, 0.03, shaftD + 0.04), [0, collarY + 0.005, 0]);

  // Projecting stone cornice springer collar at the top of the pier shaft
  push('stoneLight', new THREE.BoxGeometry(0.92, 0.072, shaftD + 0.14), [0, collarY - 0.02, 0]);
  push('stoneDark', new THREE.BoxGeometry(0.86, 0.032, shaftD + 0.08), [0, collarY - 0.068, 0]);

  // Lower pier shaft with a clean TRANSVERSE arched pedestrian pass-through (zero Z-fighting!)
  const shaftTop = collarY - 0.08;
  const shaftH = Math.max(0.28, shaftTop - botY);
  const archR = 0.175;
  const archOuterR = archR + 0.044;
  const archH = Math.min(shaftH * 0.68, 0.48);
  const archSpringY = botY + Math.max(0.12, archH - archR);

  const pierShape = new THREE.Shape();
  pierShape.moveTo(-shaftW * 0.5, botY);
  pierShape.lineTo(-shaftW * 0.5, shaftTop);
  pierShape.lineTo(shaftW * 0.5, shaftTop);
  pierShape.lineTo(shaftW * 0.5, botY);
  pierShape.lineTo(archOuterR, botY);
  pierShape.lineTo(archOuterR, archSpringY);
  pierShape.absarc(0, archSpringY, archOuterR, 0, Math.PI, false);
  pierShape.lineTo(-archOuterR, botY);
  pierShape.lineTo(-shaftW * 0.5, botY);

  const pierGeo = new THREE.ExtrudeGeometry(pierShape, {
    depth: shaftD,
    bevelEnabled: false,
    curveSegments: 12,
  });
  pierGeo.translate(0, 0, -shaftD * 0.5);
  push('stone', pierGeo);

  // Brick inner tunnel ring (starts outside archR, meets stone at archOuterR -> zero Z-fighting!)
  const trimRing = new THREE.Shape();
  trimRing.moveTo(archOuterR + 0.004, botY + 0.08);
  trimRing.lineTo(archOuterR + 0.004, archSpringY);
  trimRing.absarc(0, archSpringY, archOuterR + 0.004, 0, Math.PI, false);
  trimRing.lineTo(-archOuterR - 0.004, botY + 0.08);
  trimRing.lineTo(-archR, botY + 0.08);
  trimRing.lineTo(-archR, archSpringY);
  trimRing.absarc(0, archSpringY, archR, Math.PI, 0, true);
  trimRing.lineTo(archR, botY + 0.08);
  trimRing.closePath();

  const trimGeo = new THREE.ExtrudeGeometry(trimRing, {
    depth: shaftD + 0.032,
    bevelEnabled: false,
    curveSegments: 12,
  });
  trimGeo.translate(0, 0, -(shaftD + 0.032) * 0.5);
  push('brick', trimGeo);

  // Corner light-stone pilasters / quoins on both sides of the pier
  for (const sx of [-shaftW * 0.46, shaftW * 0.46]) {
    for (const sz of [-shaftD * 0.42, shaftD * 0.42]) {
      push('stoneLight', new THREE.BoxGeometry(0.085, shaftH, 0.09), [sx, botY + shaftH * 0.5, sz]);
    }
  }

  // Chamfered wide plinth base footings resting on the ground below
  for (const sx of [-0.285, 0.285]) {
    push('stoneDark', new THREE.BoxGeometry(0.28, 0.085, shaftD + 0.14), [sx, botY + 0.042, 0]);
    push('stoneLight', new THREE.BoxGeometry(0.25, 0.05, shaftD + 0.1), [sx, botY + 0.108, 0]);
  }

  // Optional cute maintenance ladder + wooden balcony landing tucked cleanly against the side pilaster
  if (withLadder) {
    const platY = collarY - 0.05;
    const platX = -0.49;
    push('wood', new THREE.BoxGeometry(0.18, 0.028, 0.28), [platX, platY, 0]);
    push('wood', new THREE.BoxGeometry(0.02, 0.12, 0.28), [platX - 0.08, platY + 0.065, 0]);
    for (const sz of [-0.13, 0.13]) {
      push('wood', new THREE.BoxGeometry(0.18, 0.02, 0.02), [platX, platY + 0.12, sz]);
    }
    const ladderH = Math.max(0.2, platY - botY);
    for (const lz of [-0.055, 0.055]) {
      push('wood', new THREE.BoxGeometry(0.02, ladderH, 0.02), [platX - 0.06, botY + ladderH * 0.5, lz]);
    }
    const rungs = Math.max(3, Math.floor(ladderH / 0.12));
    for (let i = 1; i < rungs; i++) {
      push('wood', new THREE.BoxGeometry(0.016, 0.016, 0.11), [platX - 0.06, botY + i * (ladderH / rungs), 0]);
    }
  }

  return instantiateCached(build());
}
