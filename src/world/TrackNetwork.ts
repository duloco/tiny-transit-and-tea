import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type DirKey = 'N' | 'E' | 'S' | 'W';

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
  rampDir: [number, number] | null;
  rampSpan: number; // height difference (e.g. 0.56)
  switchBranch: boolean;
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
  });
  private readonly portalDarkMat = new THREE.MeshBasicMaterial({
    color: 0x1a1614,
  });

  private readonly switchIndicator = new THREE.Group();
  private readonly switchStraightGroup = new THREE.Group();
  private readonly switchBranchGroup = new THREE.Group();
  private switchBranchMat!: THREE.MeshStandardMaterial;
  private hoveredSwitchKey: string | null = null;
  private isLowerTerrainAt?: (gx: number, gz: number, level: number) => boolean;

  constructor(
    parent: THREE.Group,
    isLowerTerrainAt?: (gx: number, gz: number, level: number) => boolean,
  ) {
    parent.add(this.group);
    this.isLowerTerrainAt = isLowerTerrainAt;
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

  public getConnectedNeighbor(node: TrackNode, dir: (typeof TRACK_DIRS)[number]): TrackNode | null {
    const isParallel = (a: [number, number], b: [number, number]): boolean =>
      Math.abs(a[0]) === Math.abs(b[0]) && Math.abs(a[1]) === Math.abs(b[1]);

    // Ramps only connect along their slope axis, never sideways
    if (node.rampDir !== null && !isParallel([dir.dx, dir.dz], node.rampDir)) {
      return null;
    }

    const nx = node.gx + dir.dx;
    const nz = node.gz + dir.dz;

    // 1. Same level connects (unless perpendicular to a ramp, ramp-to-tunnel, or closed tunnel wall)
    const sameLevel = this.nodes.get(this.key(nx, nz, node.level));
    if (sameLevel) {
      const blockedByRampTunnel =
        (node.rampDir !== null && sameLevel.isTunnel) ||
        (sameLevel.rampDir !== null && node.isTunnel);
      const blockedByPerpRamp =
        sameLevel.rampDir !== null && !isParallel([dir.dx, dir.dz], sameLevel.rampDir);
      const blockedByClosedTunnelWall =
        (node.isTunnel &&
          !sameLevel.isTunnel &&
          node.tunnelOpenDirs !== undefined &&
          !node.tunnelOpenDirs.has(dir.key)) ||
        (sameLevel.isTunnel &&
          !node.isTunnel &&
          sameLevel.tunnelOpenDirs !== undefined &&
          !sameLevel.tunnelOpenDirs.has(dir.opposite));

      if (!blockedByRampTunnel && !blockedByPerpRamp && !blockedByClosedTunnelWall) {
        return sameLevel;
      }
      // Fall through to check adjacent level (+/- 1) if this node is a ramp climbing over a tunnel!
    }

    // 2. Adjacent level (+/- 1) connects ONLY via an actual ramp oriented along this direction
    if (!node.isTunnel) {
      for (const delta of [1, -1]) {
        const adj = this.nodes.get(this.key(nx, nz, node.level + delta));
        if (!adj || adj.isTunnel) continue;
        const lower = delta === 1 ? node : adj;
        if (lower.rampDir !== null && isParallel([dir.dx, dir.dz], lower.rampDir)) {
          return adj;
        }
      }
    }
    return null;
  }

  public getConnectedDirs(node: TrackNode) {
    return TRACK_DIRS.filter((d) => this.getConnectedNeighbor(node, d) !== null);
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
    const railGeos: THREE.BufferGeometry[] = [];
    const bridgeGeos: THREE.BufferGeometry[] = [];
    const woodGeos: THREE.BufferGeometry[] = [];
    const stoneGeos: THREE.BufferGeometry[] = [];
    const darkGeos: THREE.BufferGeometry[] = [];

    for (const node of this.nodes.values()) {
      if (node.isWater) {
        this.collectBridgeGeometries(node, bridgeGeos, woodGeos);
      }
      if (node.isTunnel) {
        this.collectTunnelPortalGeometries(node, stoneGeos, darkGeos);
      }
      this.buildTileTrack(node, sleeperMatrices, railGeos);
    }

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

    this.addMergedGroup(railGeos, this.railMat, false, false);
    this.addMergedGroup(bridgeGeos, this.bridgeMat, true, true);
    this.addMergedGroup(woodGeos, this.sleeperMat, true, false);
    this.addMergedGroup(stoneGeos, this.portalStoneMat, true, true);
    this.addMergedGroup(darkGeos, this.portalDarkMat, false, false);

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
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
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
      const endPt = this.getEdgePoint(node, -d.dx * 0.14, -d.dz * 0.14);
      this.buildSegmentCurve([edge, center, endPt], 3, sleeperMatrices, railGeos);
      if (!node.isTunnel) {
        this.addBufferStop(endPt, new THREE.Vector3(-d.dx, 0, -d.dz));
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
      const target = pos.clone().add(tan);
      target.y = dummy.position.y;
      dummy.lookAt(target);
      dummy.up.copy(UP);
      dummy.updateMatrix();
      sleeperMatrices.push(dummy.matrix.clone());
    }

    const samples = 8;
    const leftPts: THREE.Vector3[] = [];
    const rightPts: THREE.Vector3[] = [];
    const gaugeHalf = 0.14;

    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const pos = curve.getPointAt(u);
      const tan = curve.getTangentAt(u).normalize();
      const side = new THREE.Vector3().crossVectors(tan, UP).normalize();

      leftPts.push(pos.clone().addScaledVector(side, -gaugeHalf).add(new THREE.Vector3(0, 0.045, 0)));
      rightPts.push(pos.clone().addScaledVector(side, gaugeHalf).add(new THREE.Vector3(0, 0.045, 0)));
    }

    const leftCurve = new THREE.CatmullRomCurve3(leftPts, false);
    const rightCurve = new THREE.CatmullRomCurve3(rightPts, false);
    railGeos.push(new THREE.TubeGeometry(leftCurve, 10, 0.02, 5, false));
    railGeos.push(new THREE.TubeGeometry(rightCurve, 10, 0.02, 5, false));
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
    for (const dirKey of portalDirs) {
      const d = TRACK_DIRS.find((item) => item.key === dirKey)!;
      dummy.position.set(
        node.worldPos.x + d.dx * 0.49,
        baseSurfaceY,
        node.worldPos.z + d.dz * 0.49,
      );
      dummy.lookAt(dummy.position.x + d.dx, dummy.position.y, dummy.position.z + d.dz);
      dummy.updateMatrix();

      for (const sx of [-0.26, 0.26]) {
        const pillar = new THREE.BoxGeometry(0.14, 0.5, 0.18);
        pillar.translate(sx, 0.25, 0);
        pillar.applyMatrix4(dummy.matrix);
        stoneGeos.push(pillar);
      }

      const lintel = new THREE.BoxGeometry(0.68, 0.12, 0.2);
      lintel.translate(0, 0.52, 0);
      lintel.applyMatrix4(dummy.matrix);
      stoneGeos.push(lintel);

      const opening = new THREE.PlaneGeometry(0.4, 0.46);
      opening.translate(0, 0.23, 0.025);
      opening.applyMatrix4(dummy.matrix);
      darkGeos.push(opening);
    }
  }

  private collectBridgeGeometries(
    node: TrackNode,
    bridgeGeos: THREE.BufferGeometry[],
    woodGeos: THREE.BufferGeometry[],
  ): void {
    if (node.rampDir) {
      const [dx, dz] = node.rampDir;
      const pitch = Math.atan2(node.rampSpan, 1.0);
      const len = Math.hypot(0.96, node.rampSpan);
      const deck =
        dz !== 0
          ? new THREE.BoxGeometry(0.92, 0.08, len)
          : new THREE.BoxGeometry(len, 0.08, 0.92);
      if (dz !== 0) {
        deck.rotateX(-dz * pitch);
      } else {
        deck.rotateZ(dx * pitch);
      }
      deck.translate(node.worldPos.x, node.worldPos.y - 0.04, node.worldPos.z);
      bridgeGeos.push(deck);

      const offsets = [
        [-0.32, -0.32],
        [0.32, 0.32],
      ];
      for (const [ox, oz] of offsets) {
        const yAtOffset = node.worldPos.y + (ox * dx + oz * dz) * node.rampSpan;
        const h = Math.max(0.24, yAtOffset - 0.08);
        const piling = new THREE.CylinderGeometry(0.055, 0.065, h, 6);
        piling.translate(node.worldPos.x + ox, h / 2, node.worldPos.z + oz);
        woodGeos.push(piling);
      }
      return;
    }

    const deck = new THREE.BoxGeometry(0.92, 0.08, 0.92);
    deck.translate(node.worldPos.x, node.worldPos.y - 0.04, node.worldPos.z);
    bridgeGeos.push(deck);

    const offsets = [
      [-0.32, -0.32],
      [0.32, 0.32],
    ];
    const pilingHeight = Math.max(0.34, node.worldPos.y - 0.08);
    for (const [ox, oz] of offsets) {
      const piling = new THREE.CylinderGeometry(0.055, 0.065, pilingHeight, 6);
      piling.translate(node.worldPos.x + ox, pilingHeight / 2, node.worldPos.z + oz);
      woodGeos.push(piling);
    }
  }

  private clearMeshes(): void {
    while (this.group.children.length > 0) {
      const child = this.group.children[0];
      this.group.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.InstancedMesh) {
        child.geometry.dispose();
      } else if (child instanceof THREE.Group) {
        child.traverse((sub) => {
          if (sub instanceof THREE.Mesh) sub.geometry.dispose();
        });
      }
    }
  }

  private key(gx: number, gz: number, level: number): string {
    return `${gx},${gz},${level}`;
  }
}
