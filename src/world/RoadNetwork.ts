import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type RoadDir = 'N' | 'E' | 'S' | 'W';

export interface RoadNode {
  gx: number;
  gz: number;
  level: number; // 1 = grass level 0 (0.36), 2 = +1 (0.92), etc.
  isWater: boolean;
  rampDir: RoadDir | null; // Direction going UP (+1 level)
}

export interface SerializedRoadNode {
  gx: number;
  gz: number;
  level: number;
  isWater?: boolean;
  rampDir?: RoadDir | null;
}

const LEVEL_STEP = 0.56;
const ROAD_W = 0.44;
const HALF_W = ROAD_W * 0.5;
const ROAD_H = 0.012;

const COL = {
  asphalt: 0x76787d,
  asphaltAlt: 0x7c7e83,
  curb: 0xb2aca1,
  curbDark: 0x999388,
  stripe: 0xd8d1c2,
  island: 0x8ab366,
  bridgeStone: 0xa69f94,
  bridgeParapet: 0x928c82,
};

const DIR_OFFSETS: Record<RoadDir, { dx: number; dz: number; opp: RoadDir }> = {
  N: { dx: 0, dz: -1, opp: 'S' },
  S: { dx: 0, dz: 1, opp: 'N' },
  E: { dx: 1, dz: 0, opp: 'W' },
  W: { dx: -1, dz: 0, opp: 'E' },
};

const ALL_DIRS: RoadDir[] = ['N', 'E', 'S', 'W'];

const ROAD_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.9,
  flatShading: true,
});

const ROAD_XRAY_MAT = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.9,
  flatShading: true,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
});

function nodeKey(gx: number, gz: number, level: number): string {
  return `${gx},${gz},${level}`;
}

function levelBaseY(level: number): number {
  return 0.36 + (level - 1) * LEVEL_STEP;
}

function tintNonIndexed(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const count = g.attributes.position.count;
  const c = new THREE.Color(hex);
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/**
 * Vintage asphalt road network with 100% automatic tiling (straight, smooth 90° curve,
 * T-junction, 4-way cross, cul-de-sac turnaround, ramp, and arched stone bridge over water).
 * Renders the ENTIRE map's roads in **1 single draw call** using merged vertex-colored geometry.
 */
export class RoadNetwork {
  private readonly group = new THREE.Group();
  private readonly nodes = new Map<string, RoadNode>();
  private mesh: THREE.Mesh | null = null;
  private upperMesh: THREE.Mesh | null = null;
  private xrayEnabled = false;
  private xrayLevel = 1;
  private lastHasRailAt?: (gx: number, gz: number, level: number) => boolean;
  private isPierBlockedAt?: (gx: number, gz: number, level: number) => boolean;
  private halfGrid: number;

  public setPierBlockedChecker(fn: (gx: number, gz: number, level: number) => boolean): void {
    this.isPierBlockedAt = fn;
  }

  constructor(parent: THREE.Object3D, gridSize = 16) {
    this.halfGrid = (gridSize - 1) * 0.5;
    parent.add(this.group);
  }

  public setGridSize(gridSize: number): void {
    this.halfGrid = (gridSize - 1) * 0.5;
  }

  private gridToWorld(gx: number, gz: number): { x: number; z: number } {
    return { x: gx - this.halfGrid, z: gz - this.halfGrid };
  }

  public addNode(
    gx: number,
    gz: number,
    level: number,
    isWater = false,
    rampDir: RoadDir | null = null,
  ): boolean {
    const k = nodeKey(gx, gz, level);
    const existing = this.nodes.get(k);
    if (existing) {
      let changed = false;
      if (existing.isWater !== isWater) {
        existing.isWater = isWater;
        changed = true;
      }
      if (existing.rampDir !== rampDir) {
        existing.rampDir = rampDir;
        changed = true;
      }
      return changed;
    }
    this.nodes.set(k, { gx, gz, level, isWater, rampDir });
    return true;
  }

  public removeNode(gx: number, gz: number, level: number): boolean {
    return this.nodes.delete(nodeKey(gx, gz, level));
  }

  public moveNodeLevel(
    gx: number,
    gz: number,
    fromLevel: number,
    toLevel: number,
    isWater: boolean,
  ): boolean {
    const oldKey = nodeKey(gx, gz, fromLevel);
    const existing = this.nodes.get(oldKey);
    if (!existing) return false;
    const newKey = nodeKey(gx, gz, toLevel);
    if (this.nodes.has(newKey)) return false;
    this.nodes.delete(oldKey);
    this.nodes.set(newKey, {
      gx,
      gz,
      level: toLevel,
      isWater,
      rampDir: isWater ? null : existing.rampDir,
    });
    return true;
  }

  public setXRay(enabled: boolean, level: number): void {
    if (this.xrayEnabled === enabled && this.xrayLevel === level) return;
    this.xrayEnabled = enabled;
    this.xrayLevel = level;
    this.rebuild(this.lastHasRailAt);
  }

  public hasNode(gx: number, gz: number, level: number): boolean {
    return this.nodes.has(nodeKey(gx, gz, level));
  }

  public hasAnyNodeAt(gx: number, gz: number): boolean {
    for (const n of this.nodes.values()) {
      if (n.gx === gx && n.gz === gz) return true;
    }
    return false;
  }

  public getNode(gx: number, gz: number, level: number): RoadNode | undefined {
    return this.nodes.get(nodeKey(gx, gz, level));
  }

  public getNodesAt(gx: number, gz: number): RoadNode[] {
    const list: RoadNode[] = [];
    for (const n of this.nodes.values()) {
      if (n.gx === gx && n.gz === gz) list.push(n);
    }
    return list;
  }

  public getAllNodes(): RoadNode[] {
    return Array.from(this.nodes.values());
  }

  public getNodeCount(): number {
    return this.nodes.size;
  }

  public getWorldCenter(gx: number, gz: number): { x: number; z: number } {
    return this.gridToWorld(gx, gz);
  }

  public getLevelY(level: number): number {
    return levelBaseY(level) + ROAD_H;
  }

  public getConnectedNeighbors(node: RoadNode): { dir: RoadDir; node: RoadNode }[] {
    const result: { dir: RoadDir; node: RoadNode }[] = [];
    if (node.rampDir) {
      // High end connects to (level + 1) in rampDir
      const hi = DIR_OFFSETS[node.rampDir];
      const hiNode = this.nodes.get(nodeKey(node.gx + hi.dx, node.gz + hi.dz, node.level + 1));
      if (hiNode && (!hiNode.rampDir || hiNode.rampDir === node.rampDir)) {
        result.push({ dir: node.rampDir, node: hiNode });
      }
      // Low end connects to (level) in opposite direction (flat or ramp) OR to a continuing ramp at (level - 1)
      const loDir = hi.opp;
      const lo = DIR_OFFSETS[loDir];
      const loNode = this.nodes.get(nodeKey(node.gx + lo.dx, node.gz + lo.dz, node.level));
      if (loNode && (!loNode.rampDir || loNode.rampDir === node.rampDir)) {
        result.push({ dir: loDir, node: loNode });
      } else {
        const loBelow = this.nodes.get(nodeKey(node.gx + lo.dx, node.gz + lo.dz, node.level - 1));
        if (loBelow && loBelow.rampDir === node.rampDir) {
          result.push({ dir: loDir, node: loBelow });
        }
      }
      return result;
    }

    for (const d of ALL_DIRS) {
      const { dx, dz, opp } = DIR_OFFSETS[d];
      const nx = node.gx + dx;
      const nz = node.gz + dz;
      const same = this.nodes.get(nodeKey(nx, nz, node.level));
      if (same && (!same.rampDir || same.rampDir === d)) {
        result.push({ dir: d, node: same });
        continue;
      }
      const below = this.nodes.get(nodeKey(nx, nz, node.level - 1));
      if (below && below.rampDir === opp) {
        result.push({ dir: d, node: below });
      }
    }
    return result;
  }

  public clear(): void {
    this.nodes.clear();
    if (this.mesh) {
      this.mesh.geometry.dispose();
      this.group.remove(this.mesh);
      this.mesh = null;
    }
    if (this.upperMesh) {
      this.upperMesh.geometry.dispose();
      this.group.remove(this.upperMesh);
      this.upperMesh = null;
    }
  }

  public serialize(): SerializedRoadNode[] {
    return Array.from(this.nodes.values()).map((n) => ({
      gx: n.gx,
      gz: n.gz,
      level: n.level,
      isWater: n.isWater || undefined,
      rampDir: n.rampDir || undefined,
    }));
  }

  public loadFromSerialized(
    data: SerializedRoadNode[] | undefined,
    hasRailAt?: (gx: number, gz: number, level: number) => boolean,
  ): void {
    this.nodes.clear();
    if (data) {
      for (const n of data) {
        this.nodes.set(nodeKey(n.gx, n.gz, n.level), {
          gx: n.gx,
          gz: n.gz,
          level: n.level,
          isWater: Boolean(n.isWater),
          rampDir: n.rampDir ?? null,
        });
      }
    }
    this.rebuild(hasRailAt);
  }

  private getConnectedDirs(node: RoadNode): RoadDir[] {
    if (node.rampDir) {
      return [node.rampDir, DIR_OFFSETS[node.rampDir].opp];
    }
    const dirs: RoadDir[] = [];
    for (const d of ALL_DIRS) {
      const { dx, dz, opp } = DIR_OFFSETS[d];
      const nx = node.gx + dx;
      const nz = node.gz + dz;
      // Same level neighbor (flat, or the LOW end of a ramp ascending away from this tile)
      const same = this.nodes.get(nodeKey(nx, nz, node.level));
      if (same) {
        if (!same.rampDir || same.rampDir === d) {
          dirs.push(d);
          continue;
        }
      }
      // Ramp coming UP into this tile from level - 1
      const below = this.nodes.get(nodeKey(nx, nz, node.level - 1));
      if (below && below.rampDir === opp) {
        dirs.push(d);
      }
    }
    return dirs;
  }

  public rebuild(hasRailAt?: (gx: number, gz: number, level: number) => boolean): void {
    if (hasRailAt) this.lastHasRailAt = hasRailAt;
    const railCheck = hasRailAt ?? this.lastHasRailAt;

    if (this.mesh) {
      this.mesh.geometry.dispose();
      this.group.remove(this.mesh);
      this.mesh = null;
    }
    if (this.upperMesh) {
      this.upperMesh.geometry.dispose();
      this.group.remove(this.upperMesh);
      this.upperMesh = null;
    }
    if (this.nodes.size === 0) return;

    const geos: THREE.BufferGeometry[] = [];
    const upperGeos: THREE.BufferGeometry[] = [];
    let targetBucket = geos;

    const pushR = (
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
      targetBucket.push(tintNonIndexed(geo, hex));
    };

    // Flat 2-triangle quad for road markings (83% fewer tris than BoxGeometry!)
    const pushDash = (
      cx: number,
      y: number,
      cz: number,
      w: number,
      l: number,
      rot?: [number, number, number],
    ) => {
      const plane = new THREE.PlaneGeometry(w, l);
      plane.rotateX(-Math.PI / 2);
      pushR(COL.stripe, plane, [cx, y, cz], rot);
    };

    const addArm = (x: number, y: number, z: number, dir: RoadDir, len = 0.5, showDash = true) => {
      const isZ = dir === 'N' || dir === 'S';
      const sign = dir === 'S' || dir === 'E' ? 1 : -1;
      const cx = x + (isZ ? 0 : sign * len * 0.5);
      const cz = z + (isZ ? sign * len * 0.5 : 0);
      pushR(
        COL.asphalt,
        new THREE.BoxGeometry(isZ ? ROAD_W : len, ROAD_H, isZ ? len : ROAD_W),
        [cx, y + ROAD_H * 0.5, cz],
      );
      if (showDash) {
        const dashOffset = 0.28;
        const dx = cx + (isZ ? 0 : sign * (dashOffset - len * 0.5));
        const dz = cz + (isZ ? sign * (dashOffset - len * 0.5) : 0);
        pushDash(dx, y + ROAD_H + 0.004, dz, isZ ? 0.028 : 0.14, isZ ? 0.14 : 0.028);
      }
    };

    for (const node of this.nodes.values()) {
      // In X-Ray mode, hide levels strictly above xrayLevel + 1 and fade xrayLevel + 1
      if (this.xrayEnabled && node.level > this.xrayLevel + 1) {
        continue;
      }
      targetBucket =
        this.xrayEnabled && node.level > this.xrayLevel ? upperGeos : geos;

      const { x, z } = this.gridToWorld(node.gx, node.gz);
      const y = levelBaseY(node.level);
      const dirs = this.getConnectedDirs(node);
      const has = {
        N: dirs.includes('N'),
        S: dirs.includes('S'),
        E: dirs.includes('E'),
        W: dirs.includes('W'),
      };
      const isRailCrossing = railCheck ? railCheck(node.gx, node.gz, node.level) : false;

      // 1) Ramp ascending toward rampDir (terrain-hugging when on ground, stone bridge ramp when isWater/elevated!)
      if (node.rampDir) {
        const isZ = node.rampDir === 'N' || node.rampDir === 'S';
        const slopeSign = node.rampDir === 'E' || node.rampDir === 'N' ? 1 : -1;
        const slopeAng = Math.atan2(LEVEL_STEP, 1.0) * slopeSign;
        const len = Math.hypot(1.0, LEVEL_STEP) + 0.07;
        const ym = y + LEVEL_STEP * 0.5 + 0.004;
        const rot: [number, number, number] = isZ ? [slopeAng, 0, 0] : [0, 0, slopeAng];

        if (node.isWater) {
          const deckTotalW = ROAD_W + 0.16;
          const deckH = 0.09;
          const parapetOff = HALF_W + 0.055;
          const parapetW = 0.055;
          const parapetH = 0.11;
          const capW = 0.072;
          const capH = 0.02;

          // Sloped stone bridge ramp deck under the asphalt
          pushR(
            COL.bridgeStone,
            new THREE.BoxGeometry(isZ ? deckTotalW : len, deckH, isZ ? len : deckTotalW),
            [x, ym - deckH * 0.5 - 0.001, z],
            rot,
          );
          // Sloped side parapets & cap rails tucked cleanly inside the end transition pillars
          const railLen = Math.hypot(1.0, LEVEL_STEP) - 0.02;
          for (const s of [-1, 1]) {
            if (isZ) {
              pushR(
                COL.bridgeParapet,
                new THREE.BoxGeometry(parapetW, parapetH, railLen),
                [x + s * parapetOff, ym + parapetH * 0.5, z],
                rot,
              );
              pushR(
                COL.curb,
                new THREE.BoxGeometry(capW, capH, railLen),
                [x + s * parapetOff, ym + parapetH + capH * 0.5, z],
                rot,
              );
            } else {
              pushR(
                COL.bridgeParapet,
                new THREE.BoxGeometry(railLen, parapetH, parapetW),
                [x, ym + parapetH * 0.5, z + s * parapetOff],
                rot,
              );
              pushR(
                COL.curb,
                new THREE.BoxGeometry(railLen, capH, capW),
                [x, ym + parapetH + capH * 0.5, z + s * parapetOff],
                rot,
              );
            }
          }
          // Neat low stone transition pillars at both ramp ends (top & bottom) hiding the slope joint!
          const highSign = node.rampDir === 'S' || node.rampDir === 'E' ? 1 : -1;
          for (const s of [-1, 1]) {
            // High-end pillar (at y + LEVEL_STEP)
            pushR(COL.curb, new THREE.BoxGeometry(0.088, 0.148, 0.088), [
              x + (isZ ? s * parapetOff : highSign * 0.49),
              y + LEVEL_STEP + 0.074,
              z + (isZ ? highSign * 0.49 : s * parapetOff),
            ]);
            // Low-end pillar (at y)
            pushR(COL.curb, new THREE.BoxGeometry(0.088, 0.148, 0.088), [
              x + (isZ ? s * parapetOff : -highSign * 0.49),
              y + 0.074,
              z + (isZ ? -highSign * 0.49 : s * parapetOff),
            ]);
          }
          // Vertical stone pier under the high end of the bridge ramp reaching down to ground/riverbed
          // (skip if a road, rail track, or prop sits strictly below this tile so nothing overlaps!)
          const rampBlockedBelow = this.isPierBlockedAt
            ? this.isPierBlockedAt(node.gx, node.gz, node.level)
            : false;
          const pierBottom = 0.02;
          if (!rampBlockedBelow) {
            const highTopY = y + LEVEL_STEP - deckH;
            const highPierH = Math.max(0.14, highTopY - pierBottom);
            pushR(
              COL.bridgeStone,
              new THREE.BoxGeometry(isZ ? ROAD_W + 0.04 : 0.16, highPierH, isZ ? 0.16 : ROAD_W + 0.04),
              [
                x + (isZ ? 0 : highSign * 0.4),
                pierBottom + highPierH * 0.5,
                z + (isZ ? highSign * 0.4 : 0),
              ],
            );
            // Low-end footing when ramp starts over water or elevated level
            if (y > 0.365) {
              const lowPierH = Math.max(0.12, y - deckH - pierBottom);
              pushR(
                COL.bridgeStone,
                new THREE.BoxGeometry(isZ ? ROAD_W + 0.04 : 0.16, lowPierH, isZ ? 0.16 : ROAD_W + 0.04),
                [
                  x - (isZ ? 0 : highSign * 0.4),
                  pierBottom + lowPierH * 0.5,
                  z - (isZ ? highSign * 0.4 : 0),
                ],
              );
            }
          }
        }

        pushR(
          COL.asphalt,
          new THREE.BoxGeometry(isZ ? ROAD_W : len, ROAD_H + 0.012, isZ ? len : ROAD_W),
          [x, ym + ROAD_H * 0.5, z],
          rot,
        );
        // Flat dashed center line along ramp
        for (const d of [-0.26, 0, 0.26]) {
          const dy = d * LEVEL_STEP * (isZ ? -slopeSign : slopeSign);
          const dx = isZ ? 0 : d;
          const dz = isZ ? d : 0;
          pushDash(
            x + dx,
            ym + dy + ROAD_H + 0.012,
            z + dz,
            isZ ? 0.028 : 0.13,
            isZ ? 0.13 : 0.028,
            rot,
          );
        }
        continue;
      }

      // 2) Road Bridge (over water OR elevated above terrain at level +1/+2/...)
      const isCorner =
        dirs.length === 2 && (has.N || has.S) && (has.E || has.W) && !isRailCrossing;
      const deckTotalW = ROAD_W + 0.16;
      const deckH = 0.09;
      const deckCenterY = y - deckH * 0.5 - 0.001;
      const parapetOff = HALF_W + 0.055;
      const parapetW = 0.055;
      const parapetH = 0.11;
      const capW = 0.072;
      const capH = 0.02;
      const pierBottom = 0.02;
      const pierH = Math.max(0.12, y - deckH - pierBottom);
      const blockedBelow = this.isPierBlockedAt
        ? this.isPierBlockedAt(node.gx, node.gz, node.level)
        : false;

      if (node.isWater && !isCorner && dirs.length <= 2) {
        const isZ = dirs.length === 0 ? true : has.N || has.S;
        const deckW = isZ ? deckTotalW : 1.02;
        const deckL = isZ ? 1.02 : deckTotalW;
        // Straight bridge deck + parapets + corner pillars + piers
        // When crossing a rail bridge/viaduct at the same level, open the side parapets cleanly!
        pushR(COL.bridgeStone, new THREE.BoxGeometry(deckW, deckH, deckL), [x, deckCenterY, z]);
        pushR(
          COL.asphalt,
          new THREE.BoxGeometry(isZ ? ROAD_W : 1.02, ROAD_H, isZ ? 1.02 : ROAD_W),
          // When crossing a rail viaduct, lift asphalt to sit cleanly ABOVE the limestone deck
          // (wy - 0.003 = y + 0.022) and BELOW the steel rail heads (y + 0.055)
          [x, y + (isRailCrossing ? ROAD_H * 0.5 + 0.021 : ROAD_H * 0.5), z],
        );

        if (!isRailCrossing) {
          // Continuous side parapets & cap rails (no bulky posts breaking joints!)
          for (const s of [-1, 1]) {
            if (isZ) {
              pushR(COL.bridgeParapet, new THREE.BoxGeometry(parapetW, parapetH, 1.02), [
                x + s * parapetOff,
                y + parapetH * 0.5,
                z,
              ]);
              pushR(COL.curb, new THREE.BoxGeometry(capW, capH, 1.03), [
                x + s * parapetOff,
                y + parapetH + capH * 0.5,
                z,
              ]);
            } else {
              pushR(COL.bridgeParapet, new THREE.BoxGeometry(1.02, parapetH, parapetW), [
                x,
                y + parapetH * 0.5,
                z + s * parapetOff,
              ]);
              pushR(COL.curb, new THREE.BoxGeometry(1.03, capH, capW), [
                x,
                y + parapetH + capH * 0.5,
                z + s * parapetOff,
              ]);
            }
          }

          // Small end posts ONLY on truly open bridge ends (not connected to another road)
          for (const endDir of isZ ? (['N', 'S'] as RoadDir[]) : (['W', 'E'] as RoadDir[])) {
            if (dirs.includes(endDir)) continue;
            const endSign = endDir === 'S' || endDir === 'E' ? 1 : -1;
            for (const s of [-1, 1]) {
              pushR(COL.curb, new THREE.BoxGeometry(0.088, 0.145, 0.088), [
                x + (isZ ? s * parapetOff : endSign * 0.46),
                y + 0.0725,
                z + (isZ ? endSign * 0.46 : s * parapetOff),
              ]);
            }
          }
        }

        // Single slender centered pier (spaced every 2 tiles, skipped when a track/road/prop sits below!)
        const needPier =
          !isRailCrossing && !blockedBelow && (dirs.length < 2 || (node.gx + node.gz) % 2 === 0);
        if (needPier) {
          pushR(
            COL.bridgeStone,
            new THREE.BoxGeometry(isZ ? ROAD_W + 0.02 : 0.16, pierH, isZ ? 0.16 : ROAD_W + 0.02),
            [x, pierBottom + pierH * 0.5, z],
          );
        }

        if (!isRailCrossing) {
          for (const dOff of [-0.26, 0.26]) {
            pushDash(
              x + (isZ ? 0 : dOff),
              y + ROAD_H + 0.004,
              z + (isZ ? dOff : 0),
              isZ ? 0.028 : 0.14,
              isZ ? 0.14 : 0.028,
            );
          }
        }
        continue;
      }

      // 3) Isolated dot or single-connection Cul-de-sac turnaround (smooth solid teardrop, no green island)
      if (dirs.length <= 1) {
        const d = dirs.length === 1 ? dirs[0] : null;
        if (!d) {
          pushR(COL.asphalt, new THREE.CylinderGeometry(0.34, 0.34, ROAD_H, 24), [
            x,
            y + ROAD_H * 0.5,
            z,
          ]);
          continue;
        }
        // Build smooth teardrop in local XZ with road entry at +Z (z = +0.5, width ±HALF_W = ±0.22)
        const bulbR = 0.34;
        const bulbZ = -0.02;
        const dropShape = new THREE.Shape();
        dropShape.moveTo(-HALF_W, 0.5);
        dropShape.lineTo(HALF_W, 0.5);
        dropShape.bezierCurveTo(HALF_W, 0.32, bulbR, 0.16, bulbR, bulbZ);
        dropShape.absarc(0, bulbZ, bulbR, 0, Math.PI, true);
        dropShape.bezierCurveTo(-bulbR, 0.16, -HALF_W, 0.32, -HALF_W, 0.5);
        dropShape.closePath();

        const dropGeo = new THREE.ExtrudeGeometry(dropShape, {
          depth: ROAD_H,
          bevelEnabled: false,
          curveSegments: 16,
        });
        // Map shape (x, y) -> world (x, z) with extrude going downward from top face y = ROAD_H
        dropGeo.rotateX(Math.PI / 2);
        dropGeo.translate(0, ROAD_H, 0);
        const rotY =
          d === 'S' ? 0 : d === 'N' ? Math.PI : d === 'E' ? Math.PI * 0.5 : -Math.PI * 0.5;
        pushR(COL.asphalt, dropGeo, [x, y, z], [0, rotY, 0]);

        const isZ = d === 'N' || d === 'S';
        const sign = d === 'S' || d === 'E' ? 1 : -1;
        pushDash(
          x + (isZ ? 0 : sign * 0.42),
          y + ROAD_H + 0.004,
          z + (isZ ? sign * 0.42 : 0),
          isZ ? 0.028 : 0.09,
          isZ ? 0.09 : 0.028,
        );
        continue;
      }

      // 4) Smooth 90-degree Curve (rustic on ground, curved stone deck & parapets when elevated!)
      if (isCorner) {
        const sx = has.E ? 1 : -1;
        const sz = has.S ? 1 : -1;
        const px = x + sx * 0.5;
        const pz = z + sz * 0.5;
        const R = 0.5;
        const segs = 8;
        const angStart =
          sx > 0 && sz > 0
            ? Math.PI
            : sx < 0 && sz > 0
              ? Math.PI * 1.5
              : sx < 0 && sz < 0
                ? 0
                : Math.PI * 0.5;

        for (let i = 0; i < segs; i++) {
          const a0 = angStart + (i / segs) * (Math.PI * 0.5);
          const a1 = angStart + ((i + 1) / segs) * (Math.PI * 0.5);
          const am = (a0 + a1) * 0.5;
          const chord = (r: number) => 2 * r * Math.sin(Math.PI / (segs * 4)) + 0.02;

          if (node.isWater) {
            pushR(
              COL.bridgeStone,
              new THREE.BoxGeometry(deckTotalW, deckH, chord(R) * 1.44),
              [px + Math.cos(am) * R, deckCenterY, pz + Math.sin(am) * R],
              [0, -am, 0],
            );
            for (const rad of [R - parapetOff, R + parapetOff]) {
              pushR(
                COL.bridgeParapet,
                new THREE.BoxGeometry(parapetW, parapetH, chord(rad) * 1.46),
                [px + Math.cos(am) * rad, y + parapetH * 0.5, pz + Math.sin(am) * rad],
                [0, -am, 0],
              );
              pushR(
                COL.curb,
                new THREE.BoxGeometry(capW, capH, chord(rad) * 1.48),
                [px + Math.cos(am) * rad, y + parapetH + capH * 0.5, pz + Math.sin(am) * rad],
                [0, -am, 0],
              );
            }
          }

          pushR(
            COL.asphalt,
            new THREE.BoxGeometry(ROAD_W, ROAD_H, chord(R) * 1.38),
            [px + Math.cos(am) * R, y + ROAD_H * 0.5, pz + Math.sin(am) * R],
            [0, -am, 0],
          );
          if (i % 2 === 1) {
            pushDash(
              px + Math.cos(am) * R,
              y + ROAD_H + 0.004,
              pz + Math.sin(am) * R,
              0.028,
              0.09,
              [0, -am, 0],
            );
          }
        }
        if (node.isWater && !blockedBelow) {
          const midA = angStart + Math.PI * 0.25;
          pushR(
            COL.bridgeStone,
            new THREE.BoxGeometry(0.22, pierH, 0.22),
            [px + Math.cos(midA) * R, pierBottom + pierH * 0.5, pz + Math.sin(midA) * R],
          );
        }
        continue;
      }

      // 5) Straight (including level-crossing host), T-Junction, or 4-Way Cross
      if (node.isWater) {
        // Shaped stone deck under junction (exact width matching straight bridges, no square overhangs!)
        pushR(COL.bridgeStone, new THREE.BoxGeometry(deckTotalW, deckH, deckTotalW), [
          x,
          deckCenterY,
          z,
        ]);
        if (!blockedBelow) {
          pushR(COL.bridgeStone, new THREE.BoxGeometry(0.22, pierH, 0.22), [
            x,
            pierBottom + pierH * 0.5,
            z,
          ]);
        }
        for (const d of dirs) {
          const isZ = d === 'N' || d === 'S';
          const sign = d === 'S' || d === 'E' ? 1 : -1;
          const armDeckLen = 0.5 - deckTotalW * 0.5 + 0.02;
          const cx = x + (isZ ? 0 : sign * (deckTotalW * 0.5 + armDeckLen * 0.5 - 0.01));
          const cz = z + (isZ ? sign * (deckTotalW * 0.5 + armDeckLen * 0.5 - 0.01) : 0);
          pushR(
            COL.bridgeStone,
            new THREE.BoxGeometry(isZ ? deckTotalW : armDeckLen, deckH, isZ ? armDeckLen : deckTotalW),
            [cx, deckCenterY, cz],
          );
          // Side parapets along each outgoing junction arm
          for (const s of [-1, 1]) {
            if (isZ) {
              pushR(COL.bridgeParapet, new THREE.BoxGeometry(parapetW, parapetH, armDeckLen + 0.02), [
                cx + s * parapetOff,
                y + parapetH * 0.5,
                cz,
              ]);
              pushR(COL.curb, new THREE.BoxGeometry(capW, capH, armDeckLen + 0.03), [
                cx + s * parapetOff,
                y + parapetH + capH * 0.5,
                cz,
              ]);
            } else {
              pushR(COL.bridgeParapet, new THREE.BoxGeometry(armDeckLen + 0.02, parapetH, parapetW), [
                cx,
                y + parapetH * 0.5,
                cz + s * parapetOff,
              ]);
              pushR(COL.curb, new THREE.BoxGeometry(armDeckLen + 0.03, capH, capW), [
                cx,
                y + parapetH + capH * 0.5,
                cz + s * parapetOff,
              ]);
            }
          }
        }
        // Continuous stone parapet along the closed edge of an elevated T-junction
        if (dirs.length === 3) {
          if (!has.N) {
            pushR(COL.bridgeParapet, new THREE.BoxGeometry(1.02, parapetH, parapetW), [x, y + parapetH * 0.5, z - parapetOff]);
            pushR(COL.curb, new THREE.BoxGeometry(1.03, capH, capW), [x, y + parapetH + capH * 0.5, z - parapetOff]);
          } else if (!has.S) {
            pushR(COL.bridgeParapet, new THREE.BoxGeometry(1.02, parapetH, parapetW), [x, y + parapetH * 0.5, z + parapetOff]);
            pushR(COL.curb, new THREE.BoxGeometry(1.03, capH, capW), [x, y + parapetH + capH * 0.5, z + parapetOff]);
          } else if (!has.W) {
            pushR(COL.bridgeParapet, new THREE.BoxGeometry(parapetW, parapetH, 1.02), [x - parapetOff, y + parapetH * 0.5, z]);
            pushR(COL.curb, new THREE.BoxGeometry(capW, capH, 1.03), [x - parapetOff, y + parapetH + capH * 0.5, z]);
          } else if (!has.E) {
            pushR(COL.bridgeParapet, new THREE.BoxGeometry(parapetW, parapetH, 1.02), [x + parapetOff, y + parapetH * 0.5, z]);
            pushR(COL.curb, new THREE.BoxGeometry(capW, capH, 1.03), [x + parapetOff, y + parapetH + capH * 0.5, z]);
          }
        }
      }
      pushR(COL.asphalt, new THREE.BoxGeometry(ROAD_W, ROAD_H, ROAD_W), [x, y + ROAD_H * 0.5, z]);

      if (dirs.length === 2) {
        const isZ = has.N && has.S;
        if (!isRailCrossing) {
          pushDash(x, y + ROAD_H + 0.004, z, isZ ? 0.028 : 0.14, isZ ? 0.14 : 0.028);
        }
        for (const d of dirs) addArm(x, y, z, d, 0.5, !isRailCrossing);
        continue;
      }

      if (dirs.length === 3 && !isRailCrossing) {
        const throughZ = has.N && has.S;
        pushDash(x, y + ROAD_H + 0.004, z, throughZ ? 0.028 : 0.14, throughZ ? 0.14 : 0.028);
      }

      for (const d of dirs) {
        const isZ = d === 'N' || d === 'S';
        const sign = d === 'S' || d === 'E' ? 1 : -1;
        const len = 0.5 - HALF_W;
        const cx = x + (isZ ? 0 : sign * (HALF_W + len * 0.5));
        const cz = z + (isZ ? sign * (HALF_W + len * 0.5) : 0);
        pushR(
          COL.asphalt,
          new THREE.BoxGeometry(isZ ? ROAD_W : len + 0.02, ROAD_H, isZ ? len + 0.02 : ROAD_W),
          [cx, y + ROAD_H * 0.5, cz],
        );
        // Draw crisp dashed center markings on T-junctions so blocks never look blank
        if (dirs.length === 3 && !isRailCrossing) {
          const throughZ = has.N && has.S;
          const isMainArm = throughZ ? isZ : !isZ;
          const dashOff = HALF_W + len * 0.55;
          const dx = x + (isZ ? 0 : sign * dashOff);
          const dz = z + (isZ ? sign * dashOff : 0);
          if (isMainArm) {
            pushDash(dx, y + ROAD_H + 0.004, dz, isZ ? 0.028 : 0.14, isZ ? 0.14 : 0.028);
          } else {
            // Short subtle branch dash leading into the main road
            pushDash(dx, y + ROAD_H + 0.004, dz, isZ ? 0.028 : 0.11, isZ ? 0.11 : 0.028);
          }
        }
        // Flat vintage crosswalk stripes on 4-way intersections
        if (dirs.length === 4) {
          for (const o of [-0.14, -0.047, 0.047, 0.14]) {
            pushDash(
              x + (isZ ? o : sign * (HALF_W + 0.06)),
              y + ROAD_H + 0.004,
              z + (isZ ? sign * (HALF_W + 0.06) : o),
              isZ ? 0.046 : 0.085,
              isZ ? 0.085 : 0.046,
            );
          }
        }
      }
    }

    if (geos.length > 0) {
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      this.mesh = new THREE.Mesh(merged, ROAD_MAT);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.group.add(this.mesh);
    }
    if (upperGeos.length > 0) {
      const mergedUpper = mergeGeometries(upperGeos, false);
      for (const g of upperGeos) g.dispose();
      this.upperMesh = new THREE.Mesh(mergedUpper, ROAD_XRAY_MAT);
      this.upperMesh.castShadow = false;
      this.upperMesh.receiveShadow = false;
      this.group.add(this.upperMesh);
    }
  }
}
