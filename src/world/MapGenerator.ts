import type { MapTheme, PropType, TileKind } from './DioramaScene';

export interface GeneratedProp {
  gx: number;
  gz: number;
  type: PropType;
  rotY: number;
  offsetX?: number;
  offsetZ?: number;
}

export interface GeneratedMap {
  terrain: TileKind[][];
  props: GeneratedProp[];
  waterStyle: 'river' | 'lake' | 'none';
}

const SEED_WORDS = [
  'vale',
  'cha',
  'pinho',
  'neve',
  'bordo',
  'rio',
  'cereja',
  'nevoa',
  'brisa',
  'serra',
];

export function randomSeedString(): string {
  const word = SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${word}-${num}`;
}

function hashSeed(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Generates a reproducible, smooth value-noise grid sampled in [0, 1].
 */
function createNoiseSampler(rand: () => number, gridRes: number): (u: number, v: number) => number {
  const table: number[][] = [];
  for (let x = 0; x <= gridRes; x++) {
    table[x] = [];
    for (let z = 0; z <= gridRes; z++) {
      table[x][z] = rand();
    }
  }
  return (u: number, v: number) => {
    const gx = Math.max(0, Math.min(gridRes - 0.0001, u * gridRes));
    const gz = Math.max(0, Math.min(gridRes - 0.0001, v * gridRes));
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    const tx = smoothstep(gx - x0);
    const tz = smoothstep(gz - z0);
    const a = table[x0][z0];
    const b = table[x0 + 1][z0];
    const c = table[x0][z0 + 1];
    const d = table[x0 + 1][z0 + 1];
    const ab = a + (b - a) * tx;
    const cd = c + (d - c) * tx;
    return ab + (cd - ab) * tz;
  };
}

/**
 * Deterministically generates a cozy diorama valley from a text/number seed.
 * Supports varied water features (river / lake / none), terraced mountains with
 * occasional snow summits, and natural biome vegetation.
 */
export function generateProceduralMap(
  size: number,
  seed: string,
  theme: MapTheme = 'valley',
): GeneratedMap {
  const cleanSeed = seed.trim() || 'vale-cozy';
  const rand = mulberry32(hashSeed(cleanSeed));

  const nLow = createNoiseSampler(rand, 3);
  const nMid = createNoiseSampler(rand, 6);
  const nTree = createNoiseSampler(rand, 5);

  // Pick varied water layout: 45% river, 30% lake, 25% dry valley
  const waterRoll = rand();
  const waterStyle: 'river' | 'lake' | 'none' =
    waterRoll < 0.45 ? 'river' : waterRoll < 0.75 ? 'lake' : 'none';

  const riverAxis = rand() < 0.5 ? 'x' : 'z';
  const riverBase = size * (0.34 + rand() * 0.32);
  const riverFreq = 0.28 + rand() * 0.22;
  const riverPhase = rand() * Math.PI * 2;
  const riverAmp = 1.6 + rand() * 1.9;
  const riverWidth = size >= 20 ? 1.15 : 0.95;

  const lakeCx = size * (0.3 + rand() * 0.4);
  const lakeCz = size * (0.3 + rand() * 0.4);
  const lakeRx = size * (0.14 + rand() * 0.08);
  const lakeRz = size * (0.14 + rand() * 0.08);

  // Pick 1–2 dramatic ridge centers biased away from the exact middle so valleys stay buildable
  const peakCount = size >= 20 ? 2 : 1;
  const peaks: { x: number; z: number; r: number; power: number }[] = [];
  for (let i = 0; i < peakCount; i++) {
    const corner = Math.floor(rand() * 4);
    const px = corner % 2 === 0 ? size * (0.14 + rand() * 0.2) : size * (0.66 + rand() * 0.2);
    const pz = corner < 2 ? size * (0.14 + rand() * 0.2) : size * (0.66 + rand() * 0.2);
    peaks.push({
      x: px,
      z: pz,
      r: size * (0.34 + rand() * 0.16),
      power: 0.48 + rand() * 0.38,
    });
  }

  const terrain: TileKind[][] = [];
  const heights: number[][] = [];
  const maxIdx = Math.max(1, size - 1);

  for (let x = 0; x < size; x++) {
    terrain[x] = [];
    heights[x] = [];
    for (let z = 0; z < size; z++) {
      const u = x / maxIdx;
      const v = z / maxIdx;

      let h = nLow(u, v) * 0.55 + nMid(u, v) * 0.25;
      for (const pk of peaks) {
        const dist = Math.hypot(x - pk.x, z - pk.z);
        if (dist < pk.r) {
          const falloff = smoothstep(1 - dist / pk.r);
          h += falloff * pk.power;
        }
      }
      heights[x][z] = h;

      let isWater = false;
      if (waterStyle === 'river') {
        const along = riverAxis === 'x' ? x : z;
        const across = riverAxis === 'x' ? z : x;
        const center = riverBase + Math.sin(along * riverFreq + riverPhase) * riverAmp;
        isWater = Math.abs(across - center) < riverWidth;
      } else if (waterStyle === 'lake') {
        const dx = (x - lakeCx) / lakeRx;
        const dz = (z - lakeCz) / lakeRz;
        const wobble = (nMid(u, v) - 0.5) * 0.38;
        isWater = dx * dx + dz * dz + wobble < 1.0;
      }

      if (isWater) {
        terrain[x][z] = 'water';
      } else if (h > 1.08) {
        terrain[x][z] = 'peak';
      } else if (h > 0.96) {
        terrain[x][z] = 'alpine';
      } else if (h > 0.84) {
        terrain[x][z] = 'highland';
      } else if (h > 0.72) {
        terrain[x][z] = 'mountain';
      } else if (h > 0.58) {
        terrain[x][z] = 'hill';
      } else {
        terrain[x][z] = 'grass';
      }
    }
  }

  // Upgrade highest interior `peak` cells into smooth snow `summit` caps
  for (let x = 1; x < size - 1; x++) {
    for (let z = 1; z < size - 1; z++) {
      if (terrain[x][z] !== 'peak') continue;
      if (heights[x][z] > 1.18) {
        terrain[x][z] = 'summit';
      }
    }
  }

  // Scatter natural biome vegetation & micro-details
  const props: GeneratedProp[] = [];
  for (let x = 0; x < size; x++) {
    for (let z = 0; z < size; z++) {
      const kind = terrain[x][z];
      if (kind === 'water' || kind === 'summit') continue;

      const u = x / maxIdx;
      const v = z / maxIdx;
      const density = nTree(u, v);
      const r = rand();

      let nearWater = false;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (terrain[x + dx]?.[z + dz] === 'water') {
          nearWater = true;
          break;
        }
      }

      if (theme === 'desert') {
        if (kind === 'grass' || kind === 'hill') {
          if (nearWater && r < 0.2) {
            props.push({
              gx: x,
              gz: z,
              type: rand() < 0.65 ? 'tree_willow' : 'bush_moss',
              rotY: rand() * Math.PI * 2,
            });
          } else if (r < 0.09) {
            props.push({
              gx: x,
              gz: z,
              type: rand() < 0.78 ? 'rocks_moss' : 'bush_moss',
              rotY: rand() * Math.PI * 2,
              offsetX: (rand() - 0.5) * 0.4,
              offsetZ: (rand() - 0.5) * 0.4,
            });
          }
        } else if (r < 0.16) {
          props.push({
            gx: x,
            gz: z,
            type: 'rocks_moss',
            rotY: rand() * Math.PI * 2,
          });
        }
        continue;
      }

      if (kind === 'grass') {
        if (nearWater && r < 0.14) {
          props.push({ gx: x, gz: z, type: 'tree_willow', rotY: rand() * Math.PI * 2 });
        } else if (density > 0.62 && r < 0.34) {
          const pick = rand();
          const treeType: PropType =
            pick < 0.36
              ? 'tree_pine'
              : pick < 0.62
                ? 'tree_blossom'
                : pick < 0.84
                  ? 'tree_oak'
                  : 'tree_cypress';
          props.push({ gx: x, gz: z, type: treeType, rotY: rand() * Math.PI * 2 });
        } else if (r < 0.085) {
          const detail: PropType =
            rand() < 0.4 ? 'bush_moss' : rand() < 0.78 ? 'flowers_wild' : 'rocks_moss';
          props.push({
            gx: x,
            gz: z,
            type: detail,
            rotY: rand() * Math.PI * 2,
            offsetX: (rand() - 0.5) * 0.4,
            offsetZ: (rand() - 0.5) * 0.4,
          });
        }
      } else if (kind === 'hill') {
        if (density > 0.5 && r < 0.32) {
          const pick = rand();
          const treeType: PropType =
            pick < 0.48 ? 'tree_pine' : pick < 0.74 ? 'tree_cypress' : 'tree_oak';
          props.push({ gx: x, gz: z, type: treeType, rotY: rand() * Math.PI * 2 });
        } else if (r < 0.08) {
          props.push({
            gx: x,
            gz: z,
            type: rand() < 0.6 ? 'rocks_moss' : 'bush_moss',
            rotY: rand() * Math.PI * 2,
            offsetX: (rand() - 0.5) * 0.36,
            offsetZ: (rand() - 0.5) * 0.36,
          });
        }
      } else if (kind === 'mountain' || kind === 'highland') {
        if (r < 0.22) {
          props.push({ gx: x, gz: z, type: 'tree_pine', rotY: rand() * Math.PI * 2 });
        } else if (r < 0.3) {
          props.push({
            gx: x,
            gz: z,
            type: 'rocks_moss',
            rotY: rand() * Math.PI * 2,
          });
        }
      } else if (kind === 'alpine' && r < 0.14) {
        props.push({
          gx: x,
          gz: z,
          type: 'rocks_moss',
          rotY: rand() * Math.PI * 2,
        });
      }
    }
  }

  return { terrain, props, waterStyle };
}
