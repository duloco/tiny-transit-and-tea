import * as THREE from 'three';
import {
  createVintageCarMesh,
  setVintageCarLighting,
  type VintageCarKind,
} from './CarModels';
import type { RoadDir, RoadNetwork, RoadNode } from './RoadNetwork';

const DIR_VEC: Record<RoadDir, { dx: number; dz: number; opp: RoadDir }> = {
  N: { dx: 0, dz: -1, opp: 'S' },
  S: { dx: 0, dz: 1, opp: 'N' },
  E: { dx: 1, dz: 0, opp: 'W' },
  W: { dx: -1, dz: 0, opp: 'E' },
};

const LANE_OFFSET = 0.1; // Right-hand lane offset on 0.44-wide road
const LEVEL_STEP = 0.56;

interface CarAgent {
  mesh: THREE.Group;
  kind: VintageCarKind;
  curNode: RoadNode;
  entryDir: RoadDir; // Edge side of curNode the car ENTERED from (N/E/S/W)
  exitDir: RoadDir; // Edge side of curNode the car is HEADING toward (N/E/S/W)
  isUTurn: boolean; // Circular turnaround inside cul-de-sac
  progress: number; // 0..1 across curNode
  baseSpeed: number; // tiles/sec
  curSpeed: number; // smoothed speed (brakes at level crossings & behind cars)
  phase: number;
  pos: THREE.Vector3;
  fwd: THREE.Vector3;
}

const CAR_ROSTER: { kind: VintageCarKind; alt: boolean; speed: number }[] = [
  { kind: 'sedan', alt: false, speed: 0.78 },
  { kind: 'truck', alt: false, speed: 0.7 },
  { kind: 'roadster', alt: false, speed: 0.86 },
  { kind: 'sedan', alt: true, speed: 0.75 },
  { kind: 'roadster', alt: true, speed: 0.82 },
];

/**
 * Right-hand vector for a travel direction (dx, dz) in Three.js XZ (Y up):
 * Forward (0, -1) [North] -> Right (+1, 0) [East] => (-dz, dx)
 */
function rightOf(dx: number, dz: number): { rx: number; rz: number } {
  return { rx: -dz, rz: dx };
}

/**
 * Manages cozy automatic 1920s car traffic on RoadNetwork:
 * - Auto-scales 1–5 cars with road length (toggleable on/off)
 * - Drives cleanly in right-hand lanes with smooth Bezier turns
 * - Loops gracefully around cul-de-sac roundabouts
 * - Follows ramp slopes with realistic pitch
 * - Stops politely before rail crossings when the train is approaching
 */
export class CarSystem {
  private readonly group = new THREE.Group();
  private readonly cars: CarAgent[] = [];
  private enabled = true;
  private xrayEnabled = false;
  private xrayLevel = 1;
  private followCarIndex = 0;
  private hiddenCarIndex: number | null = null;
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpAhead = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();

  constructor(
    parent: THREE.Object3D,
    private readonly roads: RoadNetwork,
    private readonly hasRailAt: (gx: number, gz: number, level: number) => boolean,
  ) {
    parent.add(this.group);
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getActiveCarCount(): number {
    return this.enabled ? this.cars.length : 0;
  }

  public cycleFollowCar(): number {
    if (!this.enabled || this.cars.length === 0) return 0;
    this.setCarHidden(false);
    this.followCarIndex = (this.followCarIndex + 1) % this.cars.length;
    return this.followCarIndex;
  }

  public setCarHidden(hidden: boolean): void {
    if (this.hiddenCarIndex !== null && this.cars[this.hiddenCarIndex]) {
      this.cars[this.hiddenCarIndex].mesh.visible =
        !this.xrayEnabled || this.cars[this.hiddenCarIndex].curNode.level <= this.xrayLevel;
    }
    this.hiddenCarIndex = null;
    if (hidden && this.cars.length > 0) {
      const idx = ((this.followCarIndex % this.cars.length) + this.cars.length) % this.cars.length;
      this.hiddenCarIndex = idx;
      this.cars[idx].mesh.visible = false;
    }
  }

  public getCinematicState(): {
    ready: boolean;
    pos: THREE.Vector3;
    forward: THREE.Vector3;
    inTunnel: boolean;
    justTeleported: boolean;
    index: number;
    total: number;
    kind: VintageCarKind;
  } {
    if (!this.enabled || this.cars.length === 0) {
      return {
        ready: false,
        pos: this.tmpPos,
        forward: this.tmpDir,
        inTunnel: false,
        justTeleported: false,
        index: 0,
        total: 0,
        kind: 'sedan',
      };
    }
    const idx = ((this.followCarIndex % this.cars.length) + this.cars.length) % this.cars.length;
    const car = this.cars[idx];
    return {
      ready: true,
      pos: car.pos,
      forward: car.fwd,
      inTunnel: false,
      justTeleported: false,
      index: idx,
      total: this.cars.length,
      kind: car.kind,
    };
  }

  public setXRay(enabled: boolean, level: number): void {
    this.xrayEnabled = enabled;
    this.xrayLevel = level;
    for (const car of this.cars) {
      car.mesh.visible = !this.xrayEnabled || car.curNode.level <= this.xrayLevel;
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
    if (enabled) {
      this.syncPopulation();
    }
  }

  public onNetworkChanged(): void {
    this.syncPopulation();
  }

  private desiredCarCount(): number {
    const count = this.roads.getNodeCount();
    if (count < 3) return 0;
    if (count < 8) return 1;
    if (count < 16) return 2;
    if (count < 28) return 3;
    if (count < 44) return 4;
    return 5;
  }

  private syncPopulation(): void {
    const allNodes = this.roads.getAllNodes();
    const validNodes = allNodes.filter((n) => this.roads.getConnectedNeighbors(n).length > 0);
    const target = validNodes.length >= 2 ? this.desiredCarCount() : 0;

    // Relocate or prune cars whose current node was deleted
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      const stillThere = this.roads.getNode(car.curNode.gx, car.curNode.gz, car.curNode.level);
      if (!stillThere || this.roads.getConnectedNeighbors(stillThere).length === 0) {
        if (validNodes.length > 0 && i < target) {
          this.placeCarOnRandomNode(car, validNodes);
        } else {
          this.group.remove(car.mesh);
          this.cars.splice(i, 1);
        }
      } else {
        car.curNode = stillThere;
        // Re-validate exitDir (and clear stale U-turn if a connecting road/ramp was just added!)
        const neighbors = this.roads.getConnectedNeighbors(stillThere);
        if (
          !neighbors.some((n) => n.dir === car.exitDir) ||
          (car.isUTurn && neighbors.length > 1)
        ) {
          const picked = this.pickExitDir(stillThere, car.entryDir);
          car.exitDir = picked.exitDir;
          car.isUTurn = picked.isUTurn;
        }
      }
    }

    // Trim excess cars if network shrank
    while (this.cars.length > target) {
      const removed = this.cars.pop();
      if (removed) this.group.remove(removed.mesh);
    }

    // Spawn additional cars up to target count
    while (this.cars.length < target && validNodes.length > 0) {
      const idx = this.cars.length;
      const spec = CAR_ROSTER[idx % CAR_ROSTER.length];
      const mesh = createVintageCarMesh(spec.kind, spec.alt);
      this.group.add(mesh);

      // Prefer a road node far from existing cars
      const spawnNode = this.pickSpreadSpawnNode(validNodes);
      const neighbors = this.roads.getConnectedNeighbors(spawnNode);
      const first = neighbors[Math.floor(Math.random() * neighbors.length)];
      const entryDir = first.dir;
      const { exitDir, isUTurn } = this.pickExitDir(spawnNode, entryDir);

      const agent: CarAgent = {
        mesh,
        kind: spec.kind,
        curNode: spawnNode,
        entryDir,
        exitDir,
        isUTurn,
        progress: 0.25 + Math.random() * 0.4,
        baseSpeed: spec.speed,
        curSpeed: spec.speed,
        phase: idx * 2.1,
        pos: new THREE.Vector3(),
        fwd: new THREE.Vector3(0, 0, 1),
      };
      this.updateAgentTransform(agent, 0);
      this.cars.push(agent);
    }
  }

  private pickSpreadSpawnNode(validNodes: RoadNode[]): RoadNode {
    if (this.cars.length === 0) {
      return validNodes[Math.floor(Math.random() * validNodes.length)];
    }
    let best = validNodes[0];
    let bestMinDist = -1;
    for (const node of validNodes) {
      const w = this.roads.getWorldCenter(node.gx, node.gz);
      let minDist = Infinity;
      for (const c of this.cars) {
        const d = Math.hypot(w.x - c.pos.x, w.z - c.pos.z);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        best = node;
      }
    }
    return best;
  }

  private placeCarOnRandomNode(car: CarAgent, validNodes: RoadNode[]): void {
    const node = this.pickSpreadSpawnNode(validNodes);
    const neighbors = this.roads.getConnectedNeighbors(node);
    const entryDir = neighbors[Math.floor(Math.random() * neighbors.length)].dir;
    const { exitDir, isUTurn } = this.pickExitDir(node, entryDir);
    car.curNode = node;
    car.entryDir = entryDir;
    car.exitDir = exitDir;
    car.isUTurn = isUTurn;
    car.progress = 0.2;
    car.curSpeed = car.baseSpeed * 0.5;
    this.updateAgentTransform(car, 0);
  }

  private pickExitDir(node: RoadNode, entryDir: RoadDir): { exitDir: RoadDir; isUTurn: boolean } {
    const neighbors = this.roads.getConnectedNeighbors(node);
    const forwardChoices = neighbors.filter((n) => n.dir !== entryDir);
    if (forwardChoices.length === 0) {
      // Dead end / cul-de-sac turnaround -> sweep around and exit back through entryDir!
      return { exitDir: entryDir, isUTurn: true };
    }
    // Equal random distribution across all available exits (50/50 at T, 33/33/33 at +)
    const chosen = forwardChoices[Math.floor(Math.random() * forwardChoices.length)];
    return { exitDir: chosen.dir, isUTurn: false };
  }

  private getUTurnMetrics(isBridgeEnd: boolean): {
    R: number;
    r1: number;
    sc: number;
    s1: number;
    alphaT: number;
    d0: number;
    arc1: number;
    arc2: number;
    totalLen: number;
  } {
    // Ground teardrop cul-de-sac: smooth R=0.21 loop concentric with bulbR=0.34 centered at s=+0.02.
    // Open bridge dead-end: compact R=0.115 turnaround inside stone parapets.
    const R = isBridgeEnd ? 0.115 : 0.21;
    const r1 = isBridgeEnd ? 0.12 : 0.24;
    const sc = isBridgeEnd ? 0.08 : 0.02;
    const sumR = R + r1;
    const lat = LANE_OFFSET + r1;
    const ds = Math.sqrt(Math.max(0.0001, sumR * sumR - lat * lat));
    const s1 = sc - ds;
    const alphaT = Math.atan2(ds, lat);
    const d0 = Math.max(0, s1 - -0.5);
    const arc1 = r1 * alphaT;
    const arc2 = R * (Math.PI + 2 * alphaT);
    const totalLen = 2 * d0 + 2 * arc1 + arc2;
    return { R, r1, sc, s1, alphaT, d0, arc1, arc2, totalLen };
  }

  private sampleCarPoint(
    node: RoadNode,
    entryDir: RoadDir,
    exitDir: RoadDir,
    isUTurn: boolean,
    tRaw: number,
    out: THREE.Vector3,
  ): void {
    const t = Math.max(0, Math.min(1, tRaw));
    const center = this.roads.getWorldCenter(node.gx, node.gz);

    // Entry point on edge `entryDir`, shifted onto right-hand incoming lane
    const eVec = DIR_VEC[entryDir];
    const inFwdX = -eVec.dx;
    const inFwdZ = -eVec.dz;
    const inRight = rightOf(inFwdX, inFwdZ);
    const p0x = center.x + eVec.dx * 0.5 + inRight.rx * LANE_OFFSET;
    const p0z = center.z + eVec.dz * 0.5 + inRight.rz * LANE_OFFSET;

    // Exit point on edge `exitDir`, shifted onto right-hand outgoing lane
    const xVec = DIR_VEC[exitDir];
    const outFwdX = xVec.dx;
    const outFwdZ = xVec.dz;
    const outRight = rightOf(outFwdX, outFwdZ);
    const p2x = center.x + xVec.dx * 0.5 + outRight.rx * LANE_OFFSET;
    const p2z = center.z + xVec.dz * 0.5 + outRight.rz * LANE_OFFSET;

    let wx: number;
    let wz: number;

    if (isUTurn) {
      // C1 tangent-continuous 5-part bulb turnaround parameterized by exact arc length:
      // straight in -> gentle right flare (r1) -> wide roundabout loop (R) -> gentle flare out -> straight out
      const m = this.getUTurnMetrics(node.isWater);
      const dist = t * m.totalLen;
      let s: number; // local forward coordinate (-0.5 at entry edge, +0.5 at far back edge)
      let w: number; // local right-hand coordinate (+LANE_OFFSET incoming, -LANE_OFFSET outgoing)

      if (dist <= m.d0) {
        s = -0.5 + dist;
        w = LANE_OFFSET;
      } else if (dist <= m.d0 + m.arc1) {
        const alpha = (dist - m.d0) / m.r1;
        s = m.s1 + m.r1 * Math.sin(alpha);
        w = LANE_OFFSET + m.r1 - m.r1 * Math.cos(alpha);
      } else if (dist <= m.d0 + m.arc1 + m.arc2) {
        const beta = Math.PI * 0.5 + m.alphaT - (dist - m.d0 - m.arc1) / m.R;
        s = m.sc + m.R * Math.cos(beta);
        w = m.R * Math.sin(beta);
      } else if (dist <= m.d0 + m.arc1 + m.arc2 + m.arc1) {
        const alpha = m.alphaT - (dist - m.d0 - m.arc1 - m.arc2) / m.r1;
        s = m.s1 + m.r1 * Math.sin(alpha);
        w = -(LANE_OFFSET + m.r1) + m.r1 * Math.cos(alpha);
      } else {
        const rem = dist - (m.d0 + 2 * m.arc1 + m.arc2);
        s = m.s1 - rem;
        w = -LANE_OFFSET;
      }

      wx = center.x + inFwdX * s + inRight.rx * w;
      wz = center.z + inFwdZ * s + inRight.rz * w;
    } else if (DIR_VEC[entryDir].opp === exitDir) {
      // Straight tile
      wx = p0x + (p2x - p0x) * t;
      wz = p0z + (p2z - p0z) * t;
    } else {
      // Smooth 90-degree turn: quadratic Bezier through the intersection of the two lane lines!
      const ctrlX = entryDir === 'N' || entryDir === 'S' ? p0x : p2x;
      const ctrlZ = entryDir === 'N' || entryDir === 'S' ? p2z : p0z;
      const omt = 1 - t;
      wx = omt * omt * p0x + 2 * omt * t * ctrlX + t * t * p2x;
      wz = omt * omt * p0z + 2 * omt * t * ctrlZ + t * t * p2z;
    }

    // Elevation (compute directly from physical XZ position on ramp so cars NEVER sink or float!)
    let wy = this.roads.getLevelY(node.level);
    if (node.rampDir) {
      const rVec = DIR_VEC[node.rampDir];
      const localProj = (wx - center.x) * rVec.dx + (wz - center.z) * rVec.dz;
      const hFrac = THREE.MathUtils.clamp(localProj + 0.5, 0, 1);
      wy += hFrac * LEVEL_STEP + 0.008;
    }

    out.set(wx, wy, wz);
  }

  private updateAgentTransform(car: CarAgent, elapsed: number): void {
    this.sampleCarPoint(car.curNode, car.entryDir, car.exitDir, car.isUTurn, car.progress, this.tmpPos);
    const eps = 0.03;
    const tAhead = Math.min(1, car.progress + eps);
    const tBehind = Math.max(0, car.progress - eps);
    if (tAhead > car.progress + 0.002) {
      this.sampleCarPoint(car.curNode, car.entryDir, car.exitDir, car.isUTurn, tAhead, this.tmpAhead);
      this.tmpDir.subVectors(this.tmpAhead, this.tmpPos);
    } else {
      this.sampleCarPoint(car.curNode, car.entryDir, car.exitDir, car.isUTurn, tBehind, this.tmpAhead);
      this.tmpDir.subVectors(this.tmpPos, this.tmpAhead);
    }

    const horizLen = Math.hypot(this.tmpDir.x, this.tmpDir.z);
    if (horizLen > 0.0001) {
      car.fwd.copy(this.tmpDir).normalize();
      const yaw = Math.atan2(this.tmpDir.x, this.tmpDir.z);
      const pitch = -Math.atan2(this.tmpDir.y, horizLen);
      car.mesh.rotation.order = 'YXZ';
      car.mesh.rotation.set(pitch, yaw, 0);
    }

    const bob = car.curSpeed > 0.08 ? Math.abs(Math.sin(elapsed * 14 + car.phase)) * 0.0018 : 0;
    car.pos.copy(this.tmpPos);
    car.mesh.position.set(this.tmpPos.x, this.tmpPos.y + bob, this.tmpPos.z);
    const isHiddenForFpv =
      this.hiddenCarIndex !== null && this.cars[this.hiddenCarIndex] === car;
    car.mesh.visible = !isHiddenForFpv && (!this.xrayEnabled || car.curNode.level <= this.xrayLevel);
  }

  private shouldYieldForTrain(
    car: CarAgent,
    trainPos: THREE.Vector3 | null,
    nextNode: RoadNode | null,
  ): boolean {
    if (!trainPos) return false;
    // Check if the NEXT tile is a level crossing and we are near the border approaching it
    if (nextNode && this.hasRailAt(nextNode.gx, nextNode.gz, nextNode.level) && car.progress > 0.52) {
      const nw = this.roads.getWorldCenter(nextNode.gx, nextNode.gz);
      const dist = Math.hypot(trainPos.x - nw.x, trainPos.z - nw.z);
      if (dist < 2.65) return true;
    }
    // Or if we just entered a level crossing tile before reaching the tracks
    if (this.hasRailAt(car.curNode.gx, car.curNode.gz, car.curNode.level) && car.progress < 0.16) {
      const cw = this.roads.getWorldCenter(car.curNode.gx, car.curNode.gz);
      const dist = Math.hypot(trainPos.x - cw.x, trainPos.z - cw.z);
      if (dist < 2.65) return true;
    }
    return false;
  }

  private shouldSlowForOtherCar(car: CarAgent): boolean {
    for (const other of this.cars) {
      if (other === car) continue;
      const dx = other.pos.x - car.pos.x;
      const dy = other.pos.y - car.pos.y;
      const dz = other.pos.z - car.pos.z;
      if (Math.abs(dy) > 0.35) continue;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.52 || dist < 0.001) continue;
      const forwardDot = (dx * car.fwd.x + dz * car.fwd.z) / dist;
      const sameDir = other.fwd.x * car.fwd.x + other.fwd.z * car.fwd.z;
      // Only brake if the other car is ahead of us and going roughly the same direction (or blocking intersection)
      if (forwardDot > 0.72 && (sameDir > 0.25 || dist < 0.3)) {
        return true;
      }
    }
    return false;
  }

  public update(
    dt: number,
    elapsed: number,
    trainPos: THREE.Vector3 | null,
    twilightFactor: number,
  ): void {
    setVintageCarLighting(twilightFactor);
    if (!this.enabled || this.cars.length === 0) return;

    const safeDt = Math.min(dt, 0.05);

    for (const car of this.cars) {
      const neighbors = this.roads.getConnectedNeighbors(car.curNode);
      const nextEntry = neighbors.find((n) => n.dir === car.exitDir);
      const nextNode = nextEntry?.node ?? null;

      let targetSpeed = car.baseSpeed;
      if (car.isUTurn) {
        // Gentle, realistic slowdown while looping around the roundabout
        targetSpeed *= 0.48;
      }
      if (this.shouldYieldForTrain(car, trainPos, nextNode) || this.shouldSlowForOtherCar(car)) {
        targetSpeed = 0;
      }

      // Smooth vintage acceleration / braking
      const rate = targetSpeed < car.curSpeed ? 3.8 : 2.1;
      car.curSpeed += (targetSpeed - car.curSpeed) * Math.min(1, safeDt * rate);
      if (targetSpeed === 0 && car.curSpeed < 0.015) car.curSpeed = 0;

      // Normalize progress speed by exact physical arc length so speed never surges inside curves
      const pathLen = car.isUTurn
        ? this.getUTurnMetrics(car.curNode.isWater).totalLen
        : car.curNode.rampDir
          ? 1.15
          : 1.0;
      car.progress += (car.curSpeed * safeDt) / pathLen;

      if (car.progress >= 1) {
        if (nextNode) {
          car.progress -= 1;
          const newEntry = DIR_VEC[car.exitDir].opp;
          car.curNode = nextNode;
          car.entryDir = newEntry;
          const picked = this.pickExitDir(nextNode, newEntry);
          car.exitDir = picked.exitDir;
          car.isUTurn = picked.isUTurn;
        } else {
          // Dead end without cul-de-sac fallback -> turn around cleanly
          car.progress = 0;
          const prevExit = car.exitDir;
          car.entryDir = prevExit;
          const picked = this.pickExitDir(car.curNode, prevExit);
          car.exitDir = picked.exitDir;
          car.isUTurn = picked.isUTurn;
        }
      }

      this.updateAgentTransform(car, elapsed);
    }
  }
}
