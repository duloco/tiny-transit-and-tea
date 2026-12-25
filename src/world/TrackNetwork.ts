import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createViaductAbutment,
  createViaductContinuousArch,
  createViaductDeckOnly,
  createViaductPier,
} from './ViaductAssets';

export type DirKey = 'N' | 'E' | 'S' | 'W';

export const PORTAL_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
export type PortalLetter = (typeof PORTAL_LETTERS)[number];

export const PORTAL_COLORS: Record<string, string> = {
  A: '#c96e4b',
  B: '#5b8c5a',
  C: '#4d79a8',
  D: '#c99a3b',
  E: '#8a5a8c',
};

export const TRACK_DIRS: { key: DirKey; dx: number; dz: number; opposite: DirKey }[] = [
  { key: 'N', dx: 0, dz: -1, opposite: 'S' },
  { key: 'E', dx: 1, dz: 0, opposite: 'W' },
  { key: 'S', dx: 0, dz: 1, opposite: 'N' },
  { key: 'W', dx: -1, dz: 0, opposite: 'E' },
];

export interface TrackNode {
  gx: number;
  gz: number;
  level: number; // 1 = grass (0.36), 2 = hill (0.92), 3 = mountain (1.48)
  worldPos: THREE.Vector3;
  isWater: boolean;
  isTunnel: boolean;
  tunnelOpenDirs?: Set<DirKey>;
  portalLabel?: string;
  rampDir: [number, number] | null;
  rampSpan: number; // height difference (e.g. 0.56)
  switchBranch: boolean;
  viaductRole?: 'pier' | 'span' | 'corner' | 'abutment' | 'open';
}

const UP = new THREE.Vector3(0, 1, 0);

export class TrackNetwork {
  public readonly group = new THREE.Group();
  private readonly nodes = new Map<string, TrackNode>();

  private readonly sleeperMat = new THREE.MeshStandardMaterial({
    color: 0x6e4e37,
    roughness: 0.9,
  });
  private readonly railMat = new THREE.MeshStandardMaterial({
    color: 0x6c737d,
    roughness: 0.38,
    metalness: 0.65,
  });
  private readonly bridgeMat = new THREE.MeshStandardMaterial({
    color: 0x8b6548,
    roughness: 0.88,
  });
  private readonly bufferWoodMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e2b,
    roughness: 0.9,
  });
  private readonly bufferRedMat = new THREE.MeshStandardMaterial({
    color: 0xc95240,
    roughness: 0.7,
  });
  private readonly portalStoneMat = new THREE.MeshStandardMaterial({
    color: 0x8e867c,
    roughness: 0.92,
    flatShading: true,
  });
  private readonly portalStoneLightMat = new THREE.MeshStandardMaterial({
    color: 0xc4bdb0,
    roughness: 0.9,
    flatShading: true,
  });
  private readonly portalBrickMat = new THREE.MeshStandardMaterial({
    color: 0xb85d44,
    roughness: 0.85,
    flatShading: true,
  });
  private readonly portalIronMat = new THREE.MeshStandardMaterial({
    color: 0x333638,
    roughness: 0.62,
    metalness: 0.45,
  });
  private readonly portalGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a1,
    emissive: 0xffb347,
    emissiveIntensity: 0.95,
    roughness: 0.35,
  });
  private readonly portalDarkMat = new THREE.MeshBasicMaterial({
    color: 0x1a1614,
  });
  private readonly portalLiningMat = new THREE.MeshStandardMaterial({
    color: 0x3b3734,
    roughness: 0.94,
    flatShading: true,
    side: THREE.DoubleSide,
  });

  private readonly switchIndicator = new THREE.Group();
  private readonly switchStraightGroup = new THREE.Group();
  private readonly switchBranchGroup = new THREE.Group();
  private switchBranchMat!: THREE.MeshStandardMaterial;
  private hoveredSwitchKey: string | null = null;
  private isLowerTerrainAt?: (gx: number, gz: number, level: number) => boolean;
  private getGroundYAt?: (gx: number, gz: number) => number;
  private isPierBlockedAt?: (gx: number, gz: number, level: number) => boolean;
  private hasRoadAt?: (gx: number, gz: number, level: number) => boolean;
  private getLowerRoadDirsAt?: (
    gx: number,
    gz: number,
    maxLevel: number,
  ) => { dx: number; dz: number }[] | null;
  private isShallowStreamAt?: (gx: number, gz: number, level: number) => boolean;
  private gridSize = 16;

  public setRoadChecker(fn: (gx: number, gz: number, level: number) => boolean): void {
    this.hasRoadAt = fn;
  }

  public setLowerRoadChecker(
    fn: (gx: number, gz: number, maxLevel: number) => { dx: number; dz: number }[] | null,
  ): void {
    this.getLowerRoadDirsAt = fn;
  }

  public setShallowStreamChecker(fn: (gx: number, gz: number, level: number) => boolean): void {
    this.isShallowStreamAt = fn;
  }
  private readonly portalBadgeCache = new Map<string, THREE.SpriteMaterial>();
  private readonly portalBadges: THREE.Sprite[] = [];
  private portalBadgesVisible = true;
  private xrayEnabled = false;
  private xrayLevel = 1;

  public setPortalBadgesVisible(visible: boolean): void {
    if (this.portalBadgesVisible === visible) return;
    this.portalBadgesVisible = visible;
    for (const badge of this.portalBadges) {
      badge.visible = visible;
    }
  }

  // Dedicated faded materials for viaducts & upper tracks above the active X-Ray level
  private readonly xrayViaductStoneMat = new THREE.MeshStandardMaterial({
    color: 0xa6a096,
    roughness: 0.9,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    flatShading: true,
  });
  private readonly xrayViaductWoodMat = new THREE.MeshStandardMaterial({
    color: 0x8b6548,
    roughness: 0.9,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  private readonly xrayViaductBrickMat = new THREE.MeshStandardMaterial({
    color: 0xb85d44,
    roughness: 0.85,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    flatShading: true,
  });
  private readonly xrayRailMat = new THREE.MeshStandardMaterial({
    color: 0x5f6670,
    roughness: 0.55,
    metalness: 0.4,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });

  public setXRay(enabled: boolean, level: number): void {
    if (this.xrayEnabled === enabled && this.xrayLevel === level) return;
    this.xrayEnabled = enabled;
    this.xrayLevel = level;
    this.rebuild();
  }

  constructor(
    parent: THREE.Group,
    isLowerTerrainAt?: (gx: number, gz: number, level: number) => boolean,
    getGroundYAt?: (gx: number, gz: number) => number,
    isPierBlockedAt?: (gx: number, gz: number, level: number) => boolean,
  ) {
    parent.add(this.group);
    this.isLowerTerrainAt = isLowerTerrainAt;
    this.getGroundYAt = getGroundYAt;
    this.isPierBlockedAt = isPierBlockedAt;
    this.buildSwitchIndicator();
    parent.add(this.switchIndicator);
  }

  public hasNode(gx: number, gz: number, level?: number): boolean {
    if (level !== undefined) {
      return this.nodes.has(this.key(gx, gz, level));
    }
    return this.getNodesAt(gx, gz).length > 0;
  }

  public isTunnel(gx: number, gz: number, level?: number): boolean {
    if (level !== undefined) {
      return this.nodes.get(this.key(gx, gz, level))?.isTunnel ?? false;
    }
    return this.getNodesAt(gx, gz).some((n) => n.isTunnel);
  }

  public getNodeAt(gx: number, gz: number, level: number): TrackNode | undefined {
    return this.nodes.get(this.key(gx, gz, level));
  }

  public getNodesAt(gx: number, gz: number): TrackNode[] {
    const res: TrackNode[] = [];
    for (const lvl of [1, 2, 3, 4, 5, 6]) {
      const n = this.nodes.get(this.key(gx, gz, lvl));
      if (n) res.push(n);
    }
    return res;
  }

  public getAllNodes(): IterableIterator<TrackNode> {
    return this.nodes.values();
  }

  public setNodeWorld(
    gx: number,
    gz: number,
    level: number,
    worldX: number,
    worldZ: number,
    trackY: number,
    isWater: boolean,
    rebuildNow = true,
    isTunnel = false,
  ): boolean {
    const k = this.key(gx, gz, level);
    if (this.nodes.has(k)) return false;

    this.nodes.set(k, {
      gx,
      gz,
      level,
      worldPos: new THREE.Vector3(worldX, trackY, worldZ),
      isWater,
      isTunnel,
      tunnelOpenDirs: isTunnel ? new Set<DirKey>() : undefined,
      rampDir: null,
      rampSpan: 0.56,
      switchBranch: false,
    });

    if (rebuildNow) {
      this.rebuild();
    }
    return true;
  }

  public openTunnelDir(gx: number, gz: number, level: number, dir: DirKey): void {
    const node = this.nodes.get(this.key(gx, gz, level));
    if (node && node.isTunnel) {
      if (!node.tunnelOpenDirs) node.tunnelOpenDirs = new Set<DirKey>();
      node.tunnelOpenDirs.add(dir);
    }
  }

  public closeTunnelDir(gx: number, gz: number, level: number, dir: DirKey): boolean {
    const node = this.nodes.get(this.key(gx, gz, level));
    if (node?.isTunnel && node.tunnelOpenDirs?.delete(dir)) {
      return true;
    }
    return false;
  }

  public updateNodeSurface(
    gx: number,
    gz: number,
    level: number,
    trackY: number,
    rampDir: [number, number] | null,
    rampSpan = 0.56,
  ): void {
    const node = this.nodes.get(this.key(gx, gz, level));
    if (node) {
      node.worldPos.y = trackY;
      node.rampDir = rampDir;
      node.rampSpan = rampSpan;
    }
  }

  public moveNodeLevel(
    gx: number,
    gz: number,
    oldLevel: number,
    newLevel: number,
    isWater: boolean,
  ): boolean {
    const oldKey = this.key(gx, gz, oldLevel);
    const newKey = this.key(gx, gz, newLevel);
    const node = this.nodes.get(oldKey);
    if (!node || this.nodes.has(newKey)) return false;

    this.nodes.delete(oldKey);
    node.level = newLevel;
    node.isWater = isWater;
    this.nodes.set(newKey, node);
    return true;
  }

  public removeNode(gx: number, gz: number, level: number, rebuildNow = true): boolean {
    const k = this.key(gx, gz, level);
    if (!this.nodes.delete(k)) return false;
    if (this.hoveredSwitchKey === k) {
      this.hoveredSwitchKey = null;
      this.switchIndicator.visible = false;
    }
    if (rebuildNow) {
      this.rebuild();
    }
    return true;
  }

  public clearAll(): void {
    this.nodes.clear();
    this.hoveredSwitchKey = null;
    this.switchIndicator.visible = false;
    this.clearMeshes();
  }

  public getNodeNearWorldPos(worldPos: THREE.Vector3, maxDist = 0.9): TrackNode | null {
    let closest: TrackNode | null = null;
    let bestD2 = maxDist * maxDist;

    for (const node of this.nodes.values()) {
      const dx = node.worldPos.x - worldPos.x;
      const dy = node.worldPos.y - worldPos.y;
      const dz = node.worldPos.z - worldPos.z;
      const d2 = dx * dx + dy * dy * 0.5 + dz * dz;
      if (d2 <= bestD2) {
        bestD2 = d2;
        closest = node;
      }
    }
    return closest;
  }

  public setGridSize(size: number): void {
    this.gridSize = size;
  }

  public getEdgeDir(node: TrackNode): DirKey | null {
    if (node.gx === 0) return 'W';
    if (node.gx === this.gridSize - 1) return 'E';
    if (node.gz === 0) return 'N';
    if (node.gz === this.gridSize - 1) return 'S';
    return null;
  }

  public setPortalLabel(
    gx: number,
    gz: number,
    level: number,
    label: string | undefined,
  ): boolean {
    const node = this.nodes.get(this.key(gx, gz, level));
    if (!node) return false;
    node.portalLabel = label;
    this.rebuild();
    return true;
  }

  public findPortalPartner(node: TrackNode): TrackNode | null {
    if (!node.portalLabel) return null;
    for (const other of this.nodes.values()) {
      if (other !== node && other.portalLabel === node.portalLabel) {
        return other;
      }
    }
    return null;
  }

  private getPortalBadgeMaterial(label: string): THREE.SpriteMaterial {
    const cached = this.portalBadgeCache.get(label);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const bg = PORTAL_COLORS[label] ?? '#c96e4b';
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#fcf6eb';
    ctx.stroke();
    ctx.fillStyle = '#fffaf3';
    ctx.font = 'bold 64px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 64, 68);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    this.portalBadgeCache.set(label, mat);
    return mat;
  }

  private addEdgePortalArch(node: TrackNode, edgeDir: DirKey, label: string): void {
    const d = TRACK_DIRS.find((m) => m.key === edgeDir)!;
    const archGroup = new THREE.Group();
    archGroup.position.set(
      node.worldPos.x + d.dx * 0.48,
      node.worldPos.y - 0.02,
      node.worldPos.z + d.dz * 0.48,
    );
    archGroup.rotation.y = Math.atan2(d.dx, d.dz);

    const col = new THREE.Color(PORTAL_COLORS[label] ?? '#c96e4b');
    const accentMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.72, flatShading: true });

    for (const sx of [-0.26, 0.26]) {
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.5, 0.13),
        this.portalStoneMat,
      );
      pillar.position.set(sx, 0.25, 0);
      pillar.castShadow = true;
      archGroup.add(pillar);
    }

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.13, 0.15),
      accentMat,
    );
    lintel.position.set(0, 0.53, 0);
    lintel.castShadow = true;
    archGroup.add(lintel);

    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.44), this.portalDarkMat);
    back.position.set(0, 0.24, 0.04);
    back.rotation.y = Math.PI;
    archGroup.add(back);

    const badge = new THREE.Sprite(this.getPortalBadgeMaterial(label));
    badge.position.set(0, 0.88, 0);
    badge.scale.set(0.44, 0.44, 1);
    badge.renderOrder = 10;
    badge.visible = this.portalBadgesVisible;
    this.portalBadges.push(badge);
    archGroup.add(badge);

    this.group.add(archGroup);
  }

  public getConnectedNeighbor(node: TrackNode, dir: (typeof TRACK_DIRS)[number]): TrackNode | null {
    const isParallel = (a: [number, number], b: [number, number]): boolean =>
      Math.abs(a[0]) === Math.abs(b[0]) && Math.abs(a[1]) === Math.abs(b[1]);

    // Ramps only connect along their slope axis, never sideways
    if (node.rampDir !== null && !isParallel([dir.dx, dir.dz], node.rampDir)) {
      return null;
    }

    const nx = node.gx + dir.dx;
    const nz = node.gz + dir.dz;

    // 0. If moving UPHILL along a ramp, prefer connecting to the upper deck (level + 1) first
    //    so a bridge ramp never drops onto a lower track passing underneath a viaduct!
    if (
      !node.isTunnel &&
      node.rampDir !== null &&
      dir.dx === node.rampDir[0] &&
      dir.dz === node.rampDir[1]
    ) {
      const upper = this.nodes.get(this.key(nx, nz, node.level + 1));
      if (upper && !upper.isTunnel) {
        return upper;
      }
    }

    // 1. Same level connects (unless perpendicular to a ramp, ramp-to-tunnel, high end of ramp, or closed tunnel wall)
    const sameLevel = this.nodes.get(this.key(nx, nz, node.level));
    if (sameLevel) {
      const blockedByRampTunnel =
        (node.rampDir !== null && sameLevel.isTunnel) ||
        (sameLevel.rampDir !== null && node.isTunnel);
      const blockedByPerpRamp =
        sameLevel.rampDir !== null && !isParallel([dir.dx, dir.dz], sameLevel.rampDir);
      // Do not connect a lower-level track (e.g. underpass under a viaduct) into the HIGH end of a ramp
      const blockedByRampHighEnd =
        (node.rampDir !== null && dir.dx === node.rampDir[0] && dir.dz === node.rampDir[1]) ||
        (sameLevel.rampDir !== null &&
          dir.dx === -sameLevel.rampDir[0] &&
          dir.dz === -sameLevel.rampDir[1]);
      const blockedByClosedTunnelWall =
        (node.isTunnel &&
          !sameLevel.isTunnel &&
          node.tunnelOpenDirs !== undefined &&
          !node.tunnelOpenDirs.has(dir.key)) ||
        (sameLevel.isTunnel &&
          !node.isTunnel &&
          sameLevel.tunnelOpenDirs !== undefined &&
          !sameLevel.tunnelOpenDirs.has(dir.opposite));

      if (
        !blockedByRampTunnel &&
        !blockedByPerpRamp &&
        !blockedByRampHighEnd &&
        !blockedByClosedTunnelWall
      ) {
        return sameLevel;
      }
      // Fall through to check adjacent level (+/- 1) if this node is a ramp climbing over a tunnel/underpass!
    }

    // 2. Adjacent level (+/- 1) connects ONLY via an actual ramp oriented so its HIGH end meets the upper node
    //    and its LOW end meets the lower node (never connecting a cliff edge into the wrong end of a ramp!).
    if (!node.isTunnel) {
      for (const delta of [1, -1]) {
        const adj = this.nodes.get(this.key(nx, nz, node.level + delta));
        if (!adj || adj.isTunnel) continue;
        if (delta === 1) {
          // Moving UP from node (lower) -> adj (upper): node's ramp MUST climb in direction `dir`
          if (node.rampDir === null || node.rampDir[0] !== dir.dx || node.rampDir[1] !== dir.dz) {
            continue;
          }
          // Upper node must not be a ramp whose HIGH end faces back into us
          if (adj.rampDir !== null && adj.rampDir[0] === -dir.dx && adj.rampDir[1] === -dir.dz) {
            continue;
          }
          return adj;
        } else {
          // Moving DOWN from node (upper) -> adj (lower): adj's ramp MUST climb in direction `-dir` (toward node!)
          if (adj.rampDir === null || adj.rampDir[0] !== -dir.dx || adj.rampDir[1] !== -dir.dz) {
            continue;
          }
          // Upper node must not be a ramp whose HIGH end faces down into adj
          if (node.rampDir !== null && node.rampDir[0] === dir.dx && node.rampDir[1] === dir.dz) {
            continue;
          }
          return adj;
        }
      }
    }
    return null;
  }

  public getConnectedDirs(node: TrackNode) {
    return TRACK_DIRS.filter((d) => this.getConnectedNeighbor(node, d) !== null);
  }

  /**
   * Finds a track node belonging to a genuine closed train-traversable circuit
   * (no 180-degree U-turns), respecting levels, directional ramps, and matched portals.
   */
  public findLoopStartNode(minCycleNodes = 4): TrackNode | null {
    const allNodes = Array.from(this.nodes.values());
    if (allNodes.length < minCycleNodes) return null;

    const getOutTransitions = (
      node: TrackNode,
      entryDir: DirKey,
    ): { next: TrackNode; nextEntry: DirKey }[] => {
      const out: { next: TrackNode; nextEntry: DirKey }[] = [];
      const portalEdge = node.portalLabel ? this.getEdgeDir(node) : null;
      const portalPartner = portalEdge ? this.findPortalPartner(node) : null;

      for (const d of TRACK_DIRS) {
        if (d.key === entryDir) continue;
        if (portalPartner && d.key === portalEdge) {
          const partnerEdge = this.getEdgeDir(portalPartner);
          if (partnerEdge) {
            out.push({ next: portalPartner, nextEntry: partnerEdge });
          }
          continue;
        }
        const nb = this.getConnectedNeighbor(node, d);
        if (nb) {
          out.push({ next: nb, nextEntry: d.opposite });
        }
      }
      return out;
    };

    const visitedGlobal = new Set<string>();
    const onStackIndex = new Map<string, number>();
    const pathNodes: TrackNode[] = [];

    const stateKey = (n: TrackNode, entry: DirKey): string =>
      `${n.gx},${n.gz},${n.level}:${entry}`;

    const dfs = (node: TrackNode, entry: DirKey): TrackNode | null => {
      const sk = stateKey(node, entry);
      const stackIdx = onStackIndex.get(sk);
      if (stackIdx !== undefined) {
        // Count distinct track nodes in the cycle slice
        const distinct = new Set<string>();
        for (let i = stackIdx; i < pathNodes.length; i++) {
          const p = pathNodes[i];
          distinct.add(`${p.gx},${p.gz},${p.level}`);
        }
        if (distinct.size >= minCycleNodes) {
          return pathNodes[stackIdx];
        }
        return null;
      }
      if (visitedGlobal.has(sk)) return null;

      visitedGlobal.add(sk);
      onStackIndex.set(sk, pathNodes.length);
      pathNodes.push(node);

      for (const t of getOutTransitions(node, entry)) {
        const hit = dfs(t.next, t.nextEntry);
        if (hit) return hit;
      }

      pathNodes.pop();
      onStackIndex.delete(sk);
      return null;
    };

    for (const start of allNodes) {
      const dirs = this.getConnectedDirs(start);
      const portalEdge = start.portalLabel ? this.getEdgeDir(start) : null;
      const hasPortal = Boolean(portalEdge && this.findPortalPartner(start));
      // Nodes on a real circuit always have degree >= 2 (counting matched portal)
      if (dirs.length + (hasPortal ? 1 : 0) < 2) continue;

      for (const d of dirs) {
        const found = dfs(start, d.key);
        if (found) return found;
      }
      if (hasPortal && portalEdge) {
        const found = dfs(start, portalEdge);
        if (found) return found;
      }
    }
    return null;
  }

  public isTJunction(gx: number, gz: number, level: number): boolean {
    const node = this.nodes.get(this.key(gx, gz, level));
    if (!node) return false;
    return this.getConnectedDirs(node).length === 3;
  }

  public toggleSwitch(
    gx: number,
    gz: number,
    level: number,
    entryDir?: DirKey | null,
  ): boolean {
    const node = this.nodes.get(this.key(gx, gz, level));
    if (!node || this.getConnectedDirs(node).length !== 3) return false;
    node.switchBranch = !node.switchBranch;
    this.setHoveredSwitchTile(gx, gz, level, entryDir);
    return true;
  }

  public setSwitch(gx: number, gz: number, level: number, value: boolean): void {
    const node = this.nodes.get(this.key(gx, gz, level));
    if (node) {
      node.switchBranch = value;
    }
  }

  public setHoveredSwitchTile(
    gx: number | null,
    gz: number | null,
    level: number | null,
    entryDir?: DirKey | null,
  ): void {
    if (gx === null || gz === null || level === null || !this.isTJunction(gx, gz, level)) {
      this.hoveredSwitchKey = null;
      this.switchIndicator.visible = false;
      return;
    }

    const node = this.nodes.get(this.key(gx, gz, level));
    if (!node) {
      this.switchIndicator.visible = false;
      return;
    }

    this.hoveredSwitchKey = this.key(gx, gz, level);
    const { straightA, stem } = this.getTJunctionArms(node);
    const knownExit = entryDir ? this.chooseExitDir(node, entryDir) : null;

    let activeDir = node.switchBranch ? stem : straightA;
    if (knownExit) {
      activeDir = knownExit;
      this.switchStraightGroup.visible = false;
      this.switchBranchGroup.visible = true;
      this.switchBranchMat.color.setHex(node.switchBranch ? 0xd95338 : 0x3b9e62);
      this.switchBranchMat.emissive.setHex(node.switchBranch ? 0xc94228 : 0x2e8550);
    } else {
      this.switchStraightGroup.visible = !node.switchBranch;
      this.switchBranchGroup.visible = node.switchBranch;
      this.switchBranchMat.color.setHex(0xd95338);
      this.switchBranchMat.emissive.setHex(0xc94228);
    }

    this.switchIndicator.position.set(node.worldPos.x, node.worldPos.y + 0.42, node.worldPos.z);
    const target = this.switchIndicator.position
      .clone()
      .add(new THREE.Vector3(activeDir.dx, 0, activeDir.dz));
    this.switchIndicator.lookAt(target);
    this.switchIndicator.visible = true;
  }

  public chooseExitDir(
    node: TrackNode,
    entryDir: DirKey | null,
  ): (typeof TRACK_DIRS)[number] | null {
    const connected = this.getConnectedDirs(node);
    const candidates = entryDir ? connected.filter((d) => d.key !== entryDir) : connected;
    if (candidates.length === 0) return null;

    if (connected.length === 4 && entryDir) {
      const entryMeta = TRACK_DIRS.find((d) => d.key === entryDir);
      if (entryMeta) {
        const straight = candidates.find((c) => c.key === entryMeta.opposite);
        if (straight) return straight;
      }
    }

    if (connected.length === 3) {
      const { straightA, straightB, stem } = this.getTJunctionArms(node);
      if (!entryDir) return node.switchBranch ? stem : straightA;
      if (entryDir === stem.key) return node.switchBranch ? straightB : straightA;
      if (entryDir === straightA.key) return node.switchBranch ? stem : straightB;
      if (entryDir === straightB.key) return node.switchBranch ? stem : straightA;
    }

    if (entryDir) {
      const entryMeta = TRACK_DIRS.find((d) => d.key === entryDir);
      if (entryMeta) {
        const straight = candidates.find((c) => c.key === entryMeta.opposite);
        if (straight) return straight;
      }
    }
    return candidates[0];
  }

  public getTileEdgePoint(node: TrackNode, dir: DirKey): THREE.Vector3 {
    const d = TRACK_DIRS.find((item) => item.key === dir)!;
    return this.getEdgePoint(node, d.dx * 0.5, d.dz * 0.5);
  }

  public rebuild(): void {
    this.clearMeshes();
    if (this.nodes.size === 0) {
      this.setHoveredSwitchTile(null, null, null);
      return;
    }

    const sleeperMatrices: THREE.Matrix4[] = [];
    const fadeSleeperMatrices: THREE.Matrix4[] = [];
    const railGeos: THREE.BufferGeometry[] = [];
    const fadeRailGeos: THREE.BufferGeometry[] = [];
    const bridgeGeos: THREE.BufferGeometry[] = [];
    const woodGeos: THREE.BufferGeometry[] = [];
    const stoneGeos: THREE.BufferGeometry[] = [];
    const stoneLightGeos: THREE.BufferGeometry[] = [];
    const brickGeos: THREE.BufferGeometry[] = [];
    const ironGeos: THREE.BufferGeometry[] = [];
    const glowGeos: THREE.BufferGeometry[] = [];
    const darkGeos: THREE.BufferGeometry[] = [];
    const liningGeos: THREE.BufferGeometry[] = [];
    const fadeStoneGeos: THREE.BufferGeometry[] = [];
    const fadeWoodGeos: THREE.BufferGeometry[] = [];
    const fadeBrickGeos: THREE.BufferGeometry[] = [];

    for (const node of this.nodes.values()) {
      const fadeAbove = this.xrayEnabled && node.level > this.xrayLevel;
      const fadeViaduct = fadeAbove && node.isWater;
      if (node.isWater) {
        this.collectBridgeGeometries(
          node,
          fadeViaduct ? fadeWoodGeos : bridgeGeos,
          fadeViaduct ? fadeWoodGeos : woodGeos,
          fadeViaduct ? fadeStoneGeos : stoneGeos,
          fadeViaduct ? fadeStoneGeos : stoneLightGeos,
          fadeViaduct ? fadeBrickGeos : brickGeos,
          ironGeos,
          glowGeos,
        );
      }
      if (node.isTunnel) {
        this.collectTunnelPortalGeometries(
          node,
          stoneGeos,
          stoneLightGeos,
          brickGeos,
          woodGeos,
          ironGeos,
          glowGeos,
          darkGeos,
        );
        // Interior arched tunnel lining for 1st-person cinematic view (hidden during X-Ray for clarity)
        if (!this.xrayEnabled) {
          this.collectTunnelInteriorGeometries(node, liningGeos, brickGeos);
        }
      }
      this.buildTileTrack(
        node,
        fadeAbove ? fadeSleeperMatrices : sleeperMatrices,
        fadeAbove ? fadeRailGeos : railGeos,
      );
    }

    this.buildContinuousViaductArches();

    if (sleeperMatrices.length > 0) {
      const sleeperGeo = new THREE.BoxGeometry(0.46, 0.035, 0.085);
      const instanced = new THREE.InstancedMesh(
        sleeperGeo,
        this.sleeperMat,
        sleeperMatrices.length,
      );
      instanced.receiveShadow = true;
      for (let i = 0; i < sleeperMatrices.length; i++) {
        instanced.setMatrixAt(i, sleeperMatrices[i]);
      }
      instanced.instanceMatrix.needsUpdate = true;
      this.group.add(instanced);
    }

    if (fadeSleeperMatrices.length > 0) {
      const sleeperGeo = new THREE.BoxGeometry(0.46, 0.035, 0.085);
      const instanced = new THREE.InstancedMesh(
        sleeperGeo,
        this.xrayViaductWoodMat,
        fadeSleeperMatrices.length,
      );
      for (let i = 0; i < fadeSleeperMatrices.length; i++) {
        instanced.setMatrixAt(i, fadeSleeperMatrices[i]);
      }
      instanced.instanceMatrix.needsUpdate = true;
      this.group.add(instanced);
    }

    this.addMergedGroup(railGeos, this.railMat, false, false);
    this.addMergedGroup(fadeRailGeos, this.xrayRailMat, false, false);
    this.addMergedGroup(bridgeGeos, this.bridgeMat, true, true);
    this.addMergedGroup(woodGeos, this.sleeperMat, true, true);
    this.addMergedGroup(stoneGeos, this.portalStoneMat, true, true);
    this.addMergedGroup(stoneLightGeos, this.portalStoneLightMat, true, true);
    this.addMergedGroup(brickGeos, this.portalBrickMat, true, true);
    this.addMergedGroup(ironGeos, this.portalIronMat, false, false);
    this.addMergedGroup(glowGeos, this.portalGlowMat, false, false);
    this.addMergedGroup(darkGeos, this.portalDarkMat, false, false);
    this.addMergedGroup(liningGeos, this.portalLiningMat, false, false);
    this.addMergedGroup(fadeStoneGeos, this.xrayViaductStoneMat, false, false);
    this.addMergedGroup(fadeWoodGeos, this.xrayViaductWoodMat, false, false);
    this.addMergedGroup(fadeBrickGeos, this.xrayViaductBrickMat, false, false);

    if (this.hoveredSwitchKey) {
      const node = this.nodes.get(this.hoveredSwitchKey);
      if (node) {
        this.setHoveredSwitchTile(node.gx, node.gz, node.level);
      } else {
        this.setHoveredSwitchTile(null, null, null);
      }
    }
  }

  private addMergedGroup(
    geos: THREE.BufferGeometry[],
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
  ): void {
    if (geos.length === 0) return;
    const normalized = geos.map((g) => {
      if (g.index) {
        const ni = g.toNonIndexed();
        g.dispose();
        return ni;
      }
      return g;
    });
    const merged = mergeGeometries(normalized, false);
    for (const g of normalized) g.dispose();
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    this.group.add(mesh);
  }

  private getTJunctionArms(node: TrackNode) {
    const connected = this.getConnectedDirs(node);
    const hasN = connected.some((d) => d.key === 'N');
    const hasS = connected.some((d) => d.key === 'S');
    const hasE = connected.some((d) => d.key === 'E');

    if (hasN && hasS) {
      return {
        straightA: TRACK_DIRS[0],
        straightB: TRACK_DIRS[2],
        stem: hasE ? TRACK_DIRS[1] : TRACK_DIRS[3],
      };
    }
    return {
      straightA: TRACK_DIRS[1],
      straightB: TRACK_DIRS[3],
      stem: hasN ? TRACK_DIRS[0] : TRACK_DIRS[2],
    };
  }

  private buildSwitchIndicator(): void {
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.30, 0.32, 0.035, 24),
      new THREE.MeshStandardMaterial({ color: 0x3b3836, roughness: 0.7 }),
    );
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.27, 0.045, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfff8e6,
        emissive: 0xffd27d,
        emissiveIntensity: 0.45,
        roughness: 0.4,
      }),
    );
    base.position.y = 0.01;

    // Straight-through double-ended arrow (emerald green)
    const straightShape = new THREE.Shape();
    straightShape.moveTo(0, 0.22);
    straightShape.lineTo(0.115, 0.085);
    straightShape.lineTo(0.042, 0.085);
    straightShape.lineTo(0.042, -0.085);
    straightShape.lineTo(0.115, -0.085);
    straightShape.lineTo(0, -0.22);
    straightShape.lineTo(-0.115, -0.085);
    straightShape.lineTo(-0.042, -0.085);
    straightShape.lineTo(-0.042, 0.085);
    straightShape.lineTo(-0.115, 0.085);
    straightShape.closePath();

    const straightGeo = new THREE.ExtrudeGeometry(straightShape, {
      depth: 0.04,
      bevelEnabled: false,
    });
    straightGeo.rotateX(Math.PI / 2);

    const straightMesh = new THREE.Mesh(
      straightGeo,
      new THREE.MeshStandardMaterial({
        color: 0x3b9e62,
        emissive: 0x2e8550,
        emissiveIntensity: 0.4,
        roughness: 0.35,
      }),
    );
    straightMesh.position.y = 0.072;
    this.switchStraightGroup.add(straightMesh);

    // Branch arrow pointing into stem (+Z for lookAt) in coral-orange
    const branchShape = new THREE.Shape();
    branchShape.moveTo(0, 0.21);
    branchShape.lineTo(0.13, 0.05);
    branchShape.lineTo(0.048, 0.05);
    branchShape.lineTo(0.048, -0.17);
    branchShape.lineTo(-0.048, -0.17);
    branchShape.lineTo(-0.048, 0.05);
    branchShape.lineTo(-0.13, 0.05);
    branchShape.closePath();

    const branchGeo = new THREE.ExtrudeGeometry(branchShape, {
      depth: 0.042,
      bevelEnabled: false,
    });
    branchGeo.rotateX(Math.PI / 2);

    this.switchBranchMat = new THREE.MeshStandardMaterial({
      color: 0xd95338,
      emissive: 0xc94228,
      emissiveIntensity: 0.45,
      roughness: 0.35,
    });
    const branchMesh = new THREE.Mesh(branchGeo, this.switchBranchMat);
    branchMesh.position.y = 0.074;
    this.switchBranchGroup.add(branchMesh);

    this.switchIndicator.add(rim, base, this.switchStraightGroup, this.switchBranchGroup);
    this.switchIndicator.visible = false;
  }

  private buildTileTrack(
    node: TrackNode,
    sleeperMatrices: THREE.Matrix4[],
    railGeos: THREE.BufferGeometry[],
  ): void {
    const connected = this.getConnectedDirs(node);

    if (connected.length === 0) {
      const p0 = this.getEdgePoint(node, 0, -0.25);
      const p1 = this.getEdgePoint(node, 0, 0.25);
      this.buildSegmentCurve([p0, p1], 2, sleeperMatrices, railGeos);
      this.addBufferStop(p1, new THREE.Vector3(0, 0, 1));
      return;
    }

    if (connected.length === 1) {
      const d = connected[0];
      const edge = this.getEdgePoint(node, d.dx * 0.5, d.dz * 0.5);
      const center = node.worldPos.clone();
      const edgeDir = node.portalLabel ? this.getEdgeDir(node) : null;
      if (edgeDir && edgeDir !== d.key) {
        const em = TRACK_DIRS.find((m) => m.key === edgeDir)!;
        const outEdge = this.getEdgePoint(node, em.dx * 0.5, em.dz * 0.5);
        this.buildSegmentCurve([edge, center, outEdge], 4, sleeperMatrices, railGeos);
        this.addEdgePortalArch(node, edgeDir, node.portalLabel!);
        return;
      }
      const endPt = this.getEdgePoint(node, -d.dx * 0.14, -d.dz * 0.14);
      this.buildSegmentCurve([edge, center, endPt], 3, sleeperMatrices, railGeos);
      if (!node.isTunnel && !node.portalLabel) {
        this.addBufferStop(endPt, new THREE.Vector3(-d.dx, 0, -d.dz));
      } else if (node.portalLabel && edgeDir) {
        this.addEdgePortalArch(node, edgeDir, node.portalLabel);
      }
      return;
    }

    if (connected.length === 2) {
      const [a, b] = connected;
      const pA = this.getEdgePoint(node, a.dx * 0.5, a.dz * 0.5);
      const pB = this.getEdgePoint(node, b.dx * 0.5, b.dz * 0.5);
      const isOpposite = a.dx + b.dx === 0 && a.dz + b.dz === 0;
      if (isOpposite) {
        const center = node.worldPos.clone();
        this.buildSegmentCurve([pA, center, pB], 4, sleeperMatrices, railGeos);
      } else {
        const ctrl = node.worldPos.clone();
        const curve = new THREE.QuadraticBezierCurve3(pA, ctrl, pB);
        this.buildCurveMesh(curve, 5, sleeperMatrices, railGeos);
      }
      return;
    }

    if (connected.length === 3) {
      const { straightA, straightB, stem } = this.getTJunctionArms(node);
      const pA = this.getEdgePoint(node, straightA.dx * 0.5, straightA.dz * 0.5);
      const pB = this.getEdgePoint(node, straightB.dx * 0.5, straightB.dz * 0.5);
      const pStem = this.getEdgePoint(node, stem.dx * 0.5, stem.dz * 0.5);
      const center = node.worldPos.clone();

      this.buildSegmentCurve([pA, center, pB], 4, sleeperMatrices, railGeos);
      this.buildCurveMesh(
        new THREE.QuadraticBezierCurve3(pA, center.clone(), pStem),
        4,
        sleeperMatrices,
        railGeos,
      );
      this.buildCurveMesh(
        new THREE.QuadraticBezierCurve3(pB, center.clone(), pStem),
        4,
        sleeperMatrices,
        railGeos,
      );
      return;
    }

    const pN = this.getEdgePoint(node, 0, -0.5);
    const pS = this.getEdgePoint(node, 0, 0.5);
    const pE = this.getEdgePoint(node, 0.5, 0);
    const pW = this.getEdgePoint(node, -0.5, 0);
    const center = node.worldPos.clone();
    this.buildSegmentCurve([pN, center, pS], 4, sleeperMatrices, railGeos);
    this.buildSegmentCurve([pW, center, pE], 4, sleeperMatrices, railGeos);
  }

  private getEdgePoint(node: TrackNode, offsetX: number, offsetZ: number): THREE.Vector3 {
    let y = node.worldPos.y;
    if (node.rampDir) {
      const [rx, rz] = node.rampDir;
      const proj = offsetX * rx + offsetZ * rz; // -0.5 (low) to +0.5 (high)
      y += proj * node.rampSpan;
    }
    return new THREE.Vector3(node.worldPos.x + offsetX, y, node.worldPos.z + offsetZ);
  }

  private buildSegmentCurve(
    pts: THREE.Vector3[],
    sleeperCount: number,
    sleeperMatrices: THREE.Matrix4[],
    railGeos: THREE.BufferGeometry[],
  ): void {
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15);
    this.buildCurveMesh(curve, sleeperCount, sleeperMatrices, railGeos);
  }

  private buildCurveMesh(
    curve: THREE.Curve<THREE.Vector3>,
    sleeperCount: number,
    sleeperMatrices: THREE.Matrix4[],
    railGeos: THREE.BufferGeometry[],
  ): void {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < sleeperCount; i++) {
      const u = (i + 0.5) / sleeperCount;
      const pos = curve.getPointAt(u);
      const tan = curve.getTangentAt(u).normalize();

      dummy.position.copy(pos);
      dummy.position.y += 0.015;
      // Tilt sleeper smoothly along the ramp slope so corners never poke up through rails
      dummy.lookAt(pos.x + tan.x, dummy.position.y + tan.y, pos.z + tan.z);
      dummy.up.copy(UP);
      dummy.updateMatrix();
      sleeperMatrices.push(dummy.matrix.clone());
    }

    const samples = 10;
    const gaugeHalf = 0.147;
    // Flat-bottom flanged steel rail profile (local [sideOffset, yOffset])
    // Top of sleeper = +0.0325; train wheel tread rests at ~+0.050
    const profile: [number, number][] = [
      [-0.021, 0.03],  // 0: outer foot bottom
      [0.021, 0.03],   // 1: inner foot bottom
      [0.021, 0.035],  // 2: inner foot lip
      [0.009, 0.038],  // 3: inner web bottom
      [0.009, 0.046],  // 4: inner web top
      [0.015, 0.048],  // 5: inner head bottom
      [0.015, 0.054],  // 6: inner head top
      [-0.015, 0.054], // 7: outer head top
      [-0.015, 0.048], // 8: outer head bottom
      [-0.009, 0.046], // 9: outer web top
      [-0.009, 0.038], // 10: outer web bottom
      [-0.021, 0.035], // 11: outer foot lip
    ];

    const sampleFrames: { pos: THREE.Vector3; side: THREE.Vector3; up: THREE.Vector3 }[] = [];
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const pos = curve.getPointAt(u);
      const tan = curve.getTangentAt(u).normalize();
      const side = new THREE.Vector3().crossVectors(tan, UP);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      else side.normalize();
      // Keep cross-section strictly vertical at tile seams (u=0, u=1) so flat <-> ramp
      // rail heads weld together with ZERO gap at the crest and ZERO overlap kink at the base!
      const slopeUp = new THREE.Vector3().crossVectors(side, tan).normalize();
      const seamBlend =
        i === 0 || i === samples
          ? 0
          : Math.min(1, Math.min(u, 1 - u) / 0.22);
      const up = new THREE.Vector3().copy(UP).lerp(slopeUp, seamBlend).normalize();
      sampleFrames.push({ pos, side, up });
    }

    for (const sign of [-1, 1] as const) {
      const offset = sign * gaugeHalf;
      const positions: number[] = [];
      const p00 = new THREE.Vector3();
      const p01 = new THREE.Vector3();
      const p10 = new THREE.Vector3();
      const p11 = new THREE.Vector3();
      const nProf = profile.length;

      for (let s = 0; s < samples; s++) {
        const f0 = sampleFrames[s];
        const f1 = sampleFrames[s + 1];
        for (let k = 0; k < nProf; k++) {
          const [xA, yA] = profile[k];
          const [xB, yB] = profile[(k + 1) % nProf];

          p00.copy(f0.pos).addScaledVector(f0.side, offset + xA).addScaledVector(f0.up, yA);
          p01.copy(f0.pos).addScaledVector(f0.side, offset + xB).addScaledVector(f0.up, yB);
          p10.copy(f1.pos).addScaledVector(f1.side, offset + xA).addScaledVector(f1.up, yA);
          p11.copy(f1.pos).addScaledVector(f1.side, offset + xB).addScaledVector(f1.up, yB);

          // Outward-facing winding (+up on rail head top, -side/+side on flanks)
          positions.push(
            p00.x, p00.y, p00.z,
            p11.x, p11.y, p11.z,
            p01.x, p01.y, p01.z,
            p00.x, p00.y, p00.z,
            p10.x, p10.y, p10.z,
            p11.x, p11.y, p11.z,
          );
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      railGeos.push(geo);
    }
  }

  private addBufferStop(pos: THREE.Vector3, outDir: THREE.Vector3): void {
    const stopGroup = new THREE.Group();
    stopGroup.position.copy(pos);
    stopGroup.lookAt(pos.clone().add(outDir));

    const postGeo = new THREE.BoxGeometry(0.05, 0.18, 0.05);
    for (const sx of [-0.14, 0.14]) {
      const post = new THREE.Mesh(postGeo, this.bufferWoodMat);
      post.position.set(sx, 0.09, 0.04);
      post.rotation.x = -0.35;
      post.castShadow = true;
      stopGroup.add(post);
    }

    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.07), this.bufferRedMat);
    beam.position.set(0, 0.14, 0.02);
    beam.castShadow = true;
    stopGroup.add(beam);

    this.group.add(stopGroup);
  }

  private collectTunnelPortalGeometries(
    node: TrackNode,
    stoneGeos: THREE.BufferGeometry[],
    stoneLightGeos: THREE.BufferGeometry[],
    brickGeos: THREE.BufferGeometry[],
    woodGeos: THREE.BufferGeometry[],
    ironGeos: THREE.BufferGeometry[],
    glowGeos: THREE.BufferGeometry[],
    darkGeos: THREE.BufferGeometry[],
  ): void {
    const baseSurfaceY = node.worldPos.y - 0.025;
    const portalDirs = new Set<DirKey>();

    if (node.tunnelOpenDirs) {
      for (const dirKey of node.tunnelOpenDirs) {
        const d = TRACK_DIRS.find((item) => item.key === dirKey)!;
        const nb = this.nodes.get(this.key(node.gx + d.dx, node.gz + d.dz, node.level));
        // Draw portal only on open exits (not into another tunnel)
        if (!nb || !nb.isTunnel) {
          if (this.isLowerTerrainAt?.(node.gx + d.dx, node.gz + d.dz, node.level) || (nb && !nb.isTunnel)) {
            portalDirs.add(dirKey);
          }
        }
      }
    }

    const dummy = new THREE.Object3D();
    const archR = 0.23; // Inner half-width 0.23 -> 0.46 wide (clears train ~0.33)
    const springY = 0.28; // Crown peak 0.51 (clears Maria Fumaca chimney ~0.445)

    for (const dirKey of portalDirs) {
      const d = TRACK_DIRS.find((item) => item.key === dirKey)!;
      dummy.position.set(
        node.worldPos.x + d.dx * 0.49,
        baseSurfaceY,
        node.worldPos.z + d.dz * 0.49,
      );
      dummy.lookAt(dummy.position.x + d.dx, dummy.position.y, dummy.position.z + d.dz);
      dummy.updateMatrix();

      const pushTo = (
        list: THREE.BufferGeometry[],
        geo: THREE.BufferGeometry,
        px: number,
        py: number,
        pz: number,
        rz = 0,
      ): void => {
        if (rz !== 0) geo.rotateZ(rz);
        geo.translate(px, py, pz);
        const nonIdx = geo.index ? geo.toNonIndexed() : geo;
        if (nonIdx !== geo) geo.dispose();
        nonIdx.applyMatrix4(dummy.matrix);
        list.push(nonIdx);
      };

      // 1. Dark arched opening backing (in front of hill face 0.4925, behind brick/timber)
      const openShape = new THREE.Shape();
      openShape.moveTo(-archR, 0);
      openShape.lineTo(archR, 0);
      openShape.lineTo(archR, springY);
      openShape.absarc(0, springY, archR, 0, Math.PI, false);
      openShape.lineTo(-archR, 0);
      const openGeo = new THREE.ShapeGeometry(openShape, 10);
      pushTo(darkGeos, openGeo, 0, 0, 0.018);

      // 2. Flanking ashlar stone headwalls + corner plinths + wing rocks (z = 0.00)
      for (const sx of [-1, 1]) {
        pushTo(stoneGeos, new THREE.BoxGeometry(0.16, 0.52, 0.095), sx * 0.34, 0.26, 0.0);
        // Stone plinth beneath each timber post
        pushTo(stoneLightGeos, new THREE.BoxGeometry(0.095, 0.085, 0.095), sx * 0.36, 0.042, 0.075);
        // Subtle base buttress stone
        pushTo(stoneGeos, new THREE.BoxGeometry(0.085, 0.11, 0.09), sx * 0.43, 0.055, 0.07, sx * -0.08);
      }

      // 3. Terracotta brick arch voussoirs (9 crisp low-poly segments) + jamb bricks (z = 0.03)
      const segs = 9;
      for (let i = 0; i < segs; i++) {
        const a = (Math.PI * (i + 0.5)) / segs;
        const vr = archR + 0.04;
        pushTo(
          brickGeos,
          new THREE.BoxGeometry(0.082, 0.078, 0.095),
          Math.cos(a) * vr,
          springY + Math.sin(a) * vr,
          0.03,
          a - Math.PI / 2,
        );
      }
      for (const sx of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          pushTo(
            brickGeos,
            new THREE.BoxGeometry(0.072, 0.088, 0.092),
            sx * (archR + 0.036),
            0.045 + j * 0.09,
            0.03,
          );
        }
      }

      // 4. Timber frame (posts + top beam + diagonal knee braces) at z = 0.085
      for (const sx of [-1, 1]) {
        pushTo(woodGeos, new THREE.BoxGeometry(0.058, 0.46, 0.058), sx * 0.36, 0.315, 0.085);
        pushTo(
          woodGeos,
          new THREE.BoxGeometry(0.155, 0.038, 0.042),
          sx * 0.275,
          0.47,
          0.082,
          sx * 0.62,
        );
      }
      pushTo(woodGeos, new THREE.BoxGeometry(0.84, 0.058, 0.068), 0, 0.555, 0.085);

      // 5. Overhanging segmented cut-stone coping along the top (z = 0.055)
      for (let i = -2; i <= 2; i++) {
        pushTo(
          stoneLightGeos,
          new THREE.BoxGeometry(0.162, 0.058, 0.165),
          i * 0.168,
          0.612,
          0.055,
        );
      }

      // 6. Compact warm hanging lantern on the right timber post (no PointLight overhead)
      const lx = 0.415;
      const ly = 0.395;
      const lz = 0.12;
      pushTo(ironGeos, new THREE.BoxGeometry(0.065, 0.013, 0.013), 0.382, ly + 0.052, lz);
      pushTo(ironGeos, new THREE.BoxGeometry(0.011, 0.03, 0.011), lx, ly + 0.036, lz);
      pushTo(ironGeos, new THREE.CylinderGeometry(0.0, 0.042, 0.032, 4), lx, ly + 0.014, lz);
      pushTo(glowGeos, new THREE.CylinderGeometry(0.028, 0.02, 0.048, 4), lx, ly - 0.024, lz);
      pushTo(ironGeos, new THREE.BoxGeometry(0.034, 0.009, 0.034), lx, ly - 0.052, lz);
    }
  }

  private collectTunnelInteriorGeometries(
    node: TrackNode,
    liningGeos: THREE.BufferGeometry[],
    brickGeos: THREE.BufferGeometry[],
  ): void {
    const baseSurfaceY = node.worldPos.y - 0.025;
    const wx = node.worldPos.x;
    const wz = node.worldPos.z;
    const openSet = new Set<DirKey>(node.tunnelOpenDirs ?? []);
    const connectedDirs = this.getConnectedDirs(node);
    for (const d of connectedDirs) {
      openSet.add(d.key);
    }

    const pushL = (
      list: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      lx: number,
      ly: number,
      lz: number,
      rx = 0,
      ry = 0,
    ): void => {
      if (rx !== 0) geo.rotateX(rx);
      if (ry !== 0) geo.rotateY(ry);
      geo.translate(wx + lx, baseSurfaceY + ly, wz + lz);
      list.push(geo);
    };

    const isStraightNS =
      openSet.size === 2 && openSet.has('N') && openSet.has('S');
    const isStraightEW =
      openSet.size === 2 && openSet.has('E') && openSet.has('W');

    // Solid dark stone/ballast floor beneath the sleepers for EVERY tunnel tile
    pushL(
      liningGeos,
      new THREE.PlaneGeometry(1.06, 1.06),
      0,
      -0.004,
      0,
      -Math.PI / 2,
    );

    if (isStraightNS || isStraightEW) {
      const rotY = isStraightEW ? Math.PI / 2 : 0;
      const archR = 0.24;
      const springY = 0.28;
      const len = 1.04; // Slight overlap eliminates hairline seams between consecutive tunnel segments

      // Open-ended half-cylinder barrel vault (curved roof inside tunnel)
      const vault = new THREE.CylinderGeometry(
        archR,
        archR,
        len,
        10,
        1,
        true,
        -Math.PI / 2,
        Math.PI,
      );
      vault.rotateX(-Math.PI / 2);
      if (rotY !== 0) vault.rotateY(rotY);
      vault.translate(wx, baseSurfaceY + springY, wz);
      liningGeos.push(vault);

      // Left and right vertical side walls beneath the arch springline
      for (const sx of [-archR, archR]) {
        const wall = new THREE.PlaneGeometry(len, springY + 0.02);
        wall.rotateY(Math.PI / 2);
        wall.translate(sx, springY * 0.5, 0);
        if (rotY !== 0) wall.rotateY(rotY);
        wall.translate(wx, baseSurfaceY, wz);
        liningGeos.push(wall);
      }

      // Two subtle brick arch ribs per tile so the 1st-person headlight gives a great sense of speed
      for (const rz of [-0.32, 0.32]) {
        const rib = new THREE.TorusGeometry(archR - 0.012, 0.022, 4, 9, Math.PI);
        rib.translate(0, springY, rz);
        if (rotY !== 0) rib.rotateY(rotY);
        rib.translate(wx, baseSurfaceY, wz);
        brickGeos.push(rib);
      }
      return;
    }

    // Curves, T-junctions, + crossings & dead-ends:
    // Sealed dark-stone chamber (0.52 half-width overlaps neighbors to prevent sky/green slivers),
    // with walls on closed sides and brick arch ribs framing every open doorway!
    const chamberHalf = 0.52;
    const ceilY = 0.525;
    pushL(
      liningGeos,
      new THREE.PlaneGeometry(chamberHalf * 2, chamberHalf * 2),
      0,
      ceilY,
      0,
      Math.PI / 2,
    );

    const archR = 0.24;
    const springY = 0.28;
    for (const d of TRACK_DIRS) {
      const wallRotY = Math.atan2(d.dx, d.dz);
      if (openSet.has(d.key)) {
        // Closed spandrel collar around the open arch so straight vaults never show sky gaps!
        const spandrel = new THREE.Shape();
        spandrel.moveTo(-chamberHalf, 0);
        spandrel.lineTo(-chamberHalf, ceilY);
        spandrel.lineTo(chamberHalf, ceilY);
        spandrel.lineTo(chamberHalf, 0);
        spandrel.lineTo(archR, 0);
        spandrel.lineTo(archR, springY);
        spandrel.absarc(0, springY, archR, 0, Math.PI, false);
        spandrel.lineTo(-archR, 0);
        spandrel.closePath();
        const sGeo = new THREE.ShapeGeometry(spandrel, 10);
        pushL(
          liningGeos,
          sGeo,
          d.dx * 0.495,
          0,
          d.dz * 0.495,
          0,
          wallRotY,
        );
        // Brick arch rib framing this curve/junction exit cleanly
        const rib = new THREE.TorusGeometry(archR - 0.01, 0.022, 4, 9, Math.PI);
        rib.translate(0, springY, 0);
        rib.rotateY(wallRotY);
        rib.translate(wx + d.dx * 0.47, baseSurfaceY, wz + d.dz * 0.47);
        brickGeos.push(rib);
      } else {
        pushL(
          liningGeos,
          new THREE.PlaneGeometry(chamberHalf * 2, ceilY + 0.02),
          d.dx * chamberHalf,
          ceilY * 0.5,
          d.dz * chamberHalf,
          0,
          wallRotY,
        );
      }
    }
  }

  private collectBridgeGeometries(
    node: TrackNode,
    bridgeGeos: THREE.BufferGeometry[],
    woodGeos: THREE.BufferGeometry[],
    stoneGeos: THREE.BufferGeometry[],
    stoneLightGeos: THREE.BufferGeometry[],
    _brickGeos: THREE.BufferGeometry[],
    ironGeos: THREE.BufferGeometry[],
    glowGeos: THREE.BufferGeometry[],
  ): void {
    const pushGeo = (
      list: THREE.BufferGeometry[],
      geo: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ): void => {
      if (rx !== 0) geo.rotateX(rx);
      if (ry !== 0) geo.rotateY(ry);
      if (rz !== 0) geo.rotateZ(rz);
      geo.translate(px, py, pz);
      list.push(geo);
    };

    const wx = node.worldPos.x;
    const wy = node.worldPos.y;
    const wz = node.worldPos.z;
    // Deck top sits flush under track sleepers (worldPos.y - 0.015) so rails align uniformly
    const deckY = wy - 0.05;

    // 1. BRIDGE RAMP SECTION (inclined deck, stepped stone abutment, inclined guardrails)
    if (node.rampDir) {
      const [dx, dz] = node.rampDir;
      const pitch = Math.atan2(node.rampSpan, 1.0);
      const len = Math.hypot(0.96, node.rampSpan);
      const rotY = Math.atan2(dx, dz); // local +Z points uphill along (dx, dz)

      const addLocal = (
        list: THREE.BufferGeometry[],
        geo: THREE.BufferGeometry,
        lx: number,
        ly: number,
        lz: number,
        rx = 0,
        rz = 0,
      ): void => {
        if (rx !== 0) geo.rotateX(rx);
        if (rz !== 0) geo.rotateZ(rz);
        geo.translate(lx, ly, lz);
        if (rotY !== 0) geo.rotateY(rotY);
        geo.translate(wx, 0, wz);
        list.push(geo);
      };

      // Inclined timber deck flush under the sloped rails
      addLocal(bridgeGeos, new THREE.BoxGeometry(0.92, 0.075, len), 0, deckY, 0, -pitch);

      // Stepped stone abutment underneath (kept cleanly below the inclined deck)
      const groundBase = 0.08;
      for (let k = 0; k < 4; k++) {
        const lz = -0.36 + k * 0.24;
        const deckAtZ = wy - 0.13 + lz * node.rampSpan;
        const h = Math.max(0.12, deckAtZ - groundBase);
        addLocal(stoneGeos, new THREE.BoxGeometry(0.76, h, 0.23), 0, groundBase + h / 2, lz);
      }
      // Tall stone pilaster on the uphill end (tucked beneath deck bottom so it never pokes through sleepers)
      const highTop = wy - 0.12 + 0.44 * node.rampSpan;
      const highH = Math.max(0.18, highTop - groundBase);
      addLocal(stoneLightGeos, new THREE.BoxGeometry(0.84, highH, 0.1), 0, groundBase + highH / 2, 0.44);

      // Inclined wooden guardrails along both sides
      for (const sx of [-0.43, 0.43]) {
        addLocal(woodGeos, new THREE.BoxGeometry(0.04, 0.028, len), sx, wy + 0.16, 0, -pitch);
        addLocal(woodGeos, new THREE.BoxGeometry(0.028, 0.02, len), sx, wy + 0.08, 0, -pitch);
        for (const lz of [-0.38, -0.13, 0.13, 0.38]) {
          const yAtZ = wy + lz * node.rampSpan;
          addLocal(woodGeos, new THREE.BoxGeometry(0.04, 0.18, 0.04), sx, yAtZ + 0.08, lz);
        }
      }
      return;
    }

    const connected = new Set<DirKey>(
      TRACK_DIRS.filter((d) => this.getConnectedNeighbor(node, d) !== null).map((d) => d.key),
    );

    // Helper: add wooden guardrails only on sides WITHOUT a connected track or perpendicular crossing road
    const hasRoadCrossingHere = Boolean(this.hasRoadAt?.(node.gx, node.gz, node.level));
    const addGuardrails = (railY: number): void => {
      for (const d of TRACK_DIRS) {
        if (connected.has(d.key)) continue;
        if (hasRoadCrossingHere) continue;
        const ry = Math.atan2(d.dx, d.dz);
        const cx = wx + d.dx * 0.43;
        const cz = wz + d.dz * 0.43;
        pushGeo(woodGeos, new THREE.BoxGeometry(0.88, 0.028, 0.036), cx, railY + 0.16, cz, 0, ry);
        pushGeo(woodGeos, new THREE.BoxGeometry(0.88, 0.02, 0.026), cx, railY + 0.08, cz, 0, ry);
        for (const tx of [-0.38, -0.13, 0.13, 0.38]) {
          const px = cx + Math.cos(ry) * tx;
          const pz = cz - Math.sin(ry) * tx;
          pushGeo(woodGeos, new THREE.BoxGeometry(0.038, 0.18, 0.038), px, railY + 0.08, pz);
        }
      }
    };

    // 2. HIGH MODULAR RAILWAY VIADUCT (level >= 2 / +1 and above, except shallow mountain streams)
    const isShallowStream = Boolean(this.isShallowStreamAt?.(node.gx, node.gz, node.level));
    if (node.level >= 2 && !isShallowStream) {
      // Find any lower non-tunnel track/bridge passing underneath (not just level - 1)
      let belowTrack: TrackNode | undefined;
      for (let lvl = node.level - 1; lvl >= 1; lvl--) {
        const cand = this.getNodeAt(node.gx, node.gz, lvl);
        if (cand && !cand.isTunnel) {
          belowTrack = cand;
          break;
        }
      }
      const terrainY = this.getGroundYAt ? this.getGroundYAt(node.gx, node.gz) : 0.14;
      const dropH = Math.max(0.58, wy - terrainY);

      const nConn = connected.has('N');
      const sConn = connected.has('S');
      const eConn = connected.has('E');
      const wConn = connected.has('W');
      const alongX = (eConn || wConn) && !(nConn || sConn);
      const axisRotY = alongX ? Math.PI / 2 : 0;

      // Check whether this tile is directly against higher/same-level solid ground (abutment / tunnel exit)
      let abutRotY: number | null = null;
      if (this.isLowerTerrainAt) {
        for (const d of TRACK_DIRS) {
          if (!connected.has(d.key)) continue;
          const nbIsLower = this.isLowerTerrainAt(node.gx + d.dx, node.gz + d.dz, node.level);
          const oppDir = TRACK_DIRS.find((m) => m.key === d.opposite)!;
          const oppIsLower = this.isLowerTerrainAt(node.gx + oppDir.dx, node.gz + oppDir.dz, node.level);
          if (!nbIsLower && oppIsLower) {
            abutRotY = Math.atan2(-d.dx, -d.dz);
            break;
          }
        }
      }

      const lowerRoadDirs = this.getLowerRoadDirsAt
        ? this.getLowerRoadDirsAt(node.gx, node.gz, node.level)
        : null;
      const blockedBelow =
        belowTrack !== undefined ||
        lowerRoadDirs !== null ||
        (this.isPierBlockedAt ? this.isPierBlockedAt(node.gx, node.gz, node.level) : false);
      const isCorner = (nConn || sConn) && (eConn || wConn);
      const alongCoord = alongX ? node.gx : node.gz;
      const isEndCap = connected.size === 1;
      const wantPier = isCorner || isEndCap || (!blockedBelow && Math.abs(alongCoord) % 3 === 0);

      // Determine whether a track OR road passes underneath OR approaches straight into this pier
      let underpassRotY: number | undefined;
      if (belowTrack) {
        const belowDirs = TRACK_DIRS.filter(
          (d) => this.getConnectedNeighbor(belowTrack, d) !== null,
        );
        const alongZ =
          belowDirs.length === 0 ||
          belowDirs.some((d) => Math.abs(d.dz) > Math.abs(d.dx));
        underpassRotY = alongZ ? 0 : Math.PI / 2;
      } else if (lowerRoadDirs) {
        const alongZ =
          lowerRoadDirs.length === 0 ||
          lowerRoadDirs.some((d) => Math.abs(d.dz) > Math.abs(d.dx));
        underpassRotY = alongZ ? 0 : Math.PI / 2;
      } else {
        // Also open the pier when a lower-level track on a neighboring tile points directly at this tile
        for (const d of TRACK_DIRS) {
          if (connected.has(d.key)) continue;
          const nbX = node.gx + d.dx;
          const nbZ = node.gz + d.dz;
          for (let lvl = node.level - 1; lvl >= 1; lvl--) {
            const nbTrack = this.getNodeAt(nbX, nbZ, lvl);
            if (!nbTrack || nbTrack.isTunnel) continue;
            const nbDirs = this.getConnectedDirs(nbTrack);
            // Open if neighbor is a straight stub pointing toward us (or single dead-end pointing away)
            const alignedWithUs =
              nbDirs.length === 0 ||
              nbDirs.some((nd) => Math.abs(nd.dx) === Math.abs(d.dx) && Math.abs(nd.dz) === Math.abs(d.dz));
            if (alignedWithUs) {
              underpassRotY = Math.abs(d.dz) > Math.abs(d.dx) ? 0 : Math.PI / 2;
              break;
            }
          }
          if (underpassRotY !== undefined) break;
        }
      }

      // Hide tall deck lanterns if another bridge/viaduct sits overhead (prevents clipping)
      let hasDeckAbove = false;
      for (let lvl = node.level + 1; lvl <= 6; lvl++) {
        const above = this.getNodeAt(node.gx, node.gz, lvl);
        if (above && !above.isTunnel) {
          hasDeckAbove = true;
          break;
        }
      }

      let vGroup: THREE.Group;
      if (isCorner) {
        const openEdgeDirs = TRACK_DIRS.filter((d) => !connected.has(d.key)).map((d) => ({
          dx: d.dx,
          dz: d.dz,
        }));
        vGroup = createViaductPier(
          dropH,
          !hasDeckAbove && !hasRoadCrossingHere,
          false,
          true,
          openEdgeDirs,
          underpassRotY,
          hasRoadCrossingHere,
        );
        vGroup.rotation.y = 0;
        node.viaductRole = 'corner';
      } else if (abutRotY !== null) {
        // Solid cliff buttress aligned to pier collar (or 4 open columns if a track or road crosses under)
        const isOpen =
          belowTrack !== undefined || lowerRoadDirs !== null || underpassRotY !== undefined;
        vGroup = createViaductAbutment(dropH, false, isOpen, hasRoadCrossingHere);
        vGroup.rotation.y = abutRotY;
        node.viaductRole = isOpen ? 'open' : 'abutment';
      } else if (wantPier) {
        const localUnderpassRotY =
          underpassRotY !== undefined ? underpassRotY - axisRotY : undefined;
        vGroup = createViaductPier(
          dropH,
          !hasDeckAbove && !hasRoadCrossingHere,
          Math.abs(alongCoord) % 6 === 0 && !hasRoadCrossingHere,
          false,
          undefined,
          localUnderpassRotY,
          hasRoadCrossingHere,
        );
        vGroup.rotation.y = axisRotY;
        node.viaductRole = underpassRotY !== undefined ? 'open' : 'pier';
      } else {
        vGroup = createViaductDeckOnly(false, hasRoadCrossingHere);
        vGroup.rotation.y = axisRotY;
        node.viaductRole = 'span';
      }
      vGroup.position.set(wx, wy - 0.022, wz);
      this.group.add(vGroup);
      return;
    }

    // 3. FLAT TIMBER BRIDGE SECTION (level 0 / over river, OR shallow timber bridge over mountain stream)
    pushGeo(bridgeGeos, new THREE.BoxGeometry(0.92, 0.075, 0.92), wx, deckY, wz);

    // Timber pillars on cut-stone plinths (short footings anchored into stream bed on elevated streams)
    const groundY = isShallowStream ? deckY - 0.14 : 0.04;
    const pilingH = isShallowStream
      ? 0.12
      : Math.max(0.24, deckY - groundY - 0.035);
    const offsets: [number, number][] = [
      [-0.33, -0.33],
      [0.33, -0.33],
      [-0.33, 0.33],
      [0.33, 0.33],
    ];
    for (const [ox, oz] of offsets) {
      if (isShallowStream) {
        pushGeo(stoneLightGeos, new THREE.BoxGeometry(0.11, 0.06, 0.11), wx + ox, deckY - 0.06, wz + oz);
      } else {
        pushGeo(stoneLightGeos, new THREE.BoxGeometry(0.13, 0.1, 0.13), wx + ox, groundY + 0.05, wz + oz);
        pushGeo(woodGeos, new THREE.BoxGeometry(0.075, pilingH, 0.075), wx + ox, groundY + 0.08 + pilingH / 2, wz + oz);
      }
    }

    addGuardrails(wy - 0.02);

    // Compact corner lantern on one exposed corner post (no extra PointLight)
    const freeDir = TRACK_DIRS.find((d) => !connected.has(d.key));
    if (freeDir && (node.gx + node.gz) % 2 === 0) {
      const lx = wx + freeDir.dx * 0.43;
      const lz = wz + freeDir.dz * 0.43;
      const ly = wy + 0.18;
      pushGeo(ironGeos, new THREE.BoxGeometry(0.02, 0.08, 0.02), lx, ly + 0.04, lz);
      pushGeo(glowGeos, new THREE.BoxGeometry(0.05, 0.058, 0.05), lx, ly + 0.105, lz);
      pushGeo(ironGeos, new THREE.CylinderGeometry(0.0, 0.048, 0.035, 4), lx, ly + 0.15, lz, 0, Math.PI / 4);
    }
  }

  private buildContinuousViaductArches(): void {
    const faceOffset = (support: TrackNode | null): number => {
      if (support?.rampDir) return 0.5; // Stop cleanly at the ramp joint (never invade ramp!)
      if (support?.viaductRole === 'corner' || support?.viaductRole === 'open') return 0.36;
      if (support?.viaductRole === 'abutment') return 0.19; // Matches flat springer face at z = +0.21
      return 0.19; // 'pier' (shaftD = 0.42 -> face at 0.21, slight 0.02 tuck for watertight join)
    };

    const visited = new Set<string>();
    const axes: { dx: number; dz: number; posKey: DirKey; negKey: DirKey; rotY: number }[] = [
      { dx: 1, dz: 0, posKey: 'E', negKey: 'W', rotY: Math.PI / 2 },
      { dx: 0, dz: 1, posKey: 'S', negKey: 'N', rotY: 0 },
    ];

    for (const node of this.nodes.values()) {
      if (!node.isWater || node.level < 2 || node.viaductRole !== 'span') continue;
      for (const axis of axes) {
        const spanKey = `${node.gx},${node.gz},${node.level}:${axis.posKey}`;
        if (visited.has(spanKey)) continue;

        const connected = new Set(this.getConnectedDirs(node).map((d) => d.key));
        if (!connected.has(axis.posKey) && !connected.has(axis.negKey)) continue;

        // Walk backward & forward along the straight axis to find the full contiguous run of `span` tiles
        let start = node;
        const negDir = TRACK_DIRS.find((d) => d.key === axis.negKey)!;
        while (true) {
          const prev = this.getConnectedNeighbor(start, negDir);
          if (!prev || !prev.isWater || prev.level < 2 || prev.viaductRole !== 'span') break;
          start = prev;
        }
        let end = node;
        const posDir = TRACK_DIRS.find((d) => d.key === axis.posKey)!;
        while (true) {
          const next = this.getConnectedNeighbor(end, posDir);
          if (!next || !next.isWater || next.level < 2 || next.viaductRole !== 'span') break;
          end = next;
        }

        // Mark all spans in this run as visited & check if any lower-level track passes beneath
        let hasTrackUnderSpan = false;
        let cur: TrackNode | null = start;
        while (cur) {
          visited.add(`${cur.gx},${cur.gz},${cur.level}:${axis.posKey}`);
          if (!hasTrackUnderSpan) {
            for (let lvl = cur.level - 1; lvl >= 1; lvl--) {
              const below = this.getNodeAt(cur.gx, cur.gz, lvl);
              if (below && !below.isTunnel) {
                hasTrackUnderSpan = true;
                break;
              }
            }
          }
          if (cur === end) break;
          cur = this.getConnectedNeighbor(cur, posDir);
        }

        // Keep the full vertical opening clear when a lower-level track runs beneath this span
        if (hasTrackUnderSpan) continue;

        // Locate flanking support nodes (`pier`, `corner`, `abutment`) on both ends
        const leftSupport = this.getConnectedNeighbor(start, negDir);
        const rightSupport = this.getConnectedNeighbor(end, posDir);

        const sCoord = axis.dx !== 0 ? start.worldPos.x : start.worldPos.z;
        const eCoord = axis.dx !== 0 ? end.worldPos.x : end.worldPos.z;

        const leftEdge = leftSupport
          ? (axis.dx !== 0 ? leftSupport.worldPos.x : leftSupport.worldPos.z) + faceOffset(leftSupport)
          : sCoord - 0.5;
        const rightEdge = rightSupport
          ? (axis.dx !== 0 ? rightSupport.worldPos.x : rightSupport.worldPos.z) - faceOffset(rightSupport)
          : eCoord + 0.5;

        const openingLen = rightEdge - leftEdge;
        if (openingLen < 0.35) continue;
        const midCoord = (leftEdge + rightEdge) * 0.5;
        const arch = createViaductContinuousArch(openingLen);
        arch.rotation.y = axis.rotY;
        const wx = axis.dx !== 0 ? midCoord : start.worldPos.x;
        const wz = axis.dx !== 0 ? start.worldPos.z : midCoord;
        arch.position.set(wx, start.worldPos.y - 0.022, wz);
        this.group.add(arch);
      }
    }
  }

  private clearMeshes(): void {
    this.portalBadges.length = 0;
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.InstancedMesh) {
        child.geometry.dispose();
      } else if (child instanceof THREE.Group) {
        child.traverse((sub) => {
          if (sub instanceof THREE.Mesh && !sub.userData.sharedGeo) sub.geometry.dispose();
        });
      }
    }
  }

  private key(gx: number, gz: number, level: number): string {
    return `${gx},${gz},${level}`;
  }
}
