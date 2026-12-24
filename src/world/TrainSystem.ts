import * as THREE from 'three';
import { TRACK_DIRS, TrackNetwork, type DirKey, type TrackNode } from './TrackNetwork';
import {
  createCoalTender,
  createDiningCarriage,
  createFlowerCarriage,
  createMailCarriage,
  createMariaFumacaLocomotive,
  createTeaCarriage,
} from './MariaFumacaModel';
import { createShinkansenTrain } from './ShinkansenModel';

export type TrainStyle = 'steam' | 'shinkansen';

interface SteamPuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  age: number;
  maxAge: number;
  scaleMult: number;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  active: boolean;
}

interface TrailSample {
  pos: THREE.Vector3;
  forward: THREE.Vector3;
  cumDist: number;
}

export class TrainSystem {
  public readonly group = new THREE.Group();
  private readonly cars: THREE.Group[] = [];
  private readonly steamCars: (THREE.Group | null)[] = [];
  private readonly shinkansenCars: THREE.Group[] = [];
  private trainStyle: TrainStyle = 'steam';
  private readonly steamOffsets = [0, 0.66, 1.24, 1.82, 2.40, 2.98];
  private readonly shinkansenOffsets = [0, 0.62, 1.2, 1.78, 2.36, 2.94];
  private readonly steamPuffs: SteamPuff[] = [];
  private chimneyAnchor: THREE.Object3D;
  private readonly headlamp: THREE.PointLight;
  private readonly cinePos = new THREE.Vector3();
  private readonly cineForward = new THREE.Vector3(0, 0, 1);
  private cineInTunnel = false;
  private teleportedFlag = false;

  private readonly startPos = new THREE.Vector3();
  private hasStartPos = false;
  private initialized = false;

  private curGx = 0;
  private curGz = 0;
  private curLevel = 1;
  private entryDir: DirKey | null = null;
  private exitDir: DirKey | null = null;
  private tileDist = 0;

  private readonly trail: TrailSample[] = [];
  private totalDist = 0;

  private paused = false;
  private readonly baseSpeed = 0.875; // 1x speed (2x = 1.75, the original default)
  private speedMultiplier = 2;
  private speed = 1.75;
  private currentSpeed = 1.75;
  private puffTimer = 0;
  private whistleTimer = 0;
  private whistlePuffCooldown = 0;
  private stationStopTimer = 0;
  private lastStoppedTileKey = '';
  private leadCarHidden = false;

  public setLeadCarHidden(hidden: boolean): void {
    if (this.leadCarHidden === hidden) return;
    this.leadCarHidden = hidden;
    const isBullet = this.trainStyle === 'shinkansen';
    if (this.steamCars[0]) {
      this.steamCars[0].visible = !hidden && !isBullet;
    }
    if (this.shinkansenCars[0]) {
      this.shinkansenCars[0].visible = !hidden && isBullet;
    }
  }

  constructor(parent: THREE.Group) {
    parent.add(this.group);

    const { group: loco, chimneyAnchor } = createMariaFumacaLocomotive();
    this.chimneyAnchor = chimneyAnchor;
    const tender = createCoalTender();
    const carriage = createTeaCarriage(0x8e3b3a, 0xf3ead8);
    const diningCar = createDiningCarriage();
    const flowerCar = createFlowerCarriage();
    const mailCar = createMailCarriage();
    const { leadCar, midCars, rearCar } = createShinkansenTrain();

    this.steamCars.push(loco, tender, carriage, diningCar, flowerCar, mailCar);
    this.shinkansenCars.push(leadCar, ...midCars, rearCar);

    for (let i = 0; i < this.shinkansenCars.length; i++) {
      const slot = new THREE.Group();
      slot.visible = false;
      this.shinkansenCars[i].visible = false;
      const steamPart = this.steamCars[i];
      if (steamPart) {
        slot.add(steamPart);
      }
      slot.add(this.shinkansenCars[i]);
      this.cars.push(slot);
      this.group.add(slot);
    }

    // Warm locomotive headlamp used inside tunnels during cinematic camera mode
    this.headlamp = new THREE.PointLight(0xffdf9e, 0, 5.5, 1.5);
    this.headlamp.position.set(0, 0.30, 0.48);
    this.cars[0].add(this.headlamp);

    const icoGeo = new THREE.IcosahedronGeometry(0.058, 0);
    const dodecaGeo = new THREE.DodecahedronGeometry(0.055, 0);
    const steamMatA = new THREE.MeshStandardMaterial({
      color: 0xfaf3e4,
      roughness: 0.92,
      flatShading: true,
    });
    const steamMatB = new THREE.MeshStandardMaterial({
      color: 0xf2e9d8,
      roughness: 0.92,
      flatShading: true,
    });
    for (let i = 0; i < 56; i++) {
      const mat = i % 2 === 0 ? steamMatA : steamMatB;
      const mesh = new THREE.Mesh(i % 2 === 0 ? icoGeo : dodecaGeo, mat);
      mesh.castShadow = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.steamPuffs.push({
        mesh,
        mat,
        age: 0,
        maxAge: 1.1,
        scaleMult: 1,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        active: false,
      });
    }
  }

  public setInitialPosition(x: number, y: number, z: number): void {
    this.startPos.set(x, y, z);
    this.hasStartPos = true;
    this.initialized = false;
  }

  public reset(): void {
    this.initialized = false;
    this.hasStartPos = false;
    this.trail.length = 0;
    this.totalDist = 0;
    this.tileDist = 0;
    this.entryDir = null;
    this.exitDir = null;
    this.stationStopTimer = 0;
    this.lastStoppedTileKey = '';
    this.teleportedFlag = false;
    for (const car of this.cars) {
      car.visible = false;
    }
    for (const p of this.steamPuffs) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setSpeedMultiplier(mult: number): void {
    this.speedMultiplier = mult;
    this.speed = this.baseSpeed * this.speedMultiplier;
  }

  public relocateNodeLevel(gx: number, gz: number, oldLevel: number, newLevel: number): void {
    if (this.curGx === gx && this.curGz === gz && this.curLevel === oldLevel) {
      this.curLevel = newLevel;
    }
  }

  public hasActiveStart(): boolean {
    return this.hasStartPos;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public getTrainStyle(): TrainStyle {
    return this.trainStyle;
  }

  public getSpeedRatio(): number {
    if (!this.initialized || !this.cars[0].visible || this.stationStopTimer > 0) return 0;
    return this.currentSpeed / 1.75; // 1.0 = default 2x cruising speed
  }

  public setTrainStyle(style: TrainStyle, silent = false): void {
    this.trainStyle = style;
    const isBullet = style === 'shinkansen';
    for (let i = 0; i < this.cars.length; i++) {
      const steamPart = this.steamCars[i];
      const hideLead = i === 0 && this.leadCarHidden;
      if (steamPart) steamPart.visible = !isBullet && !hideLead;
      this.shinkansenCars[i].visible = isBullet && !hideLead;
      if (this.initialized) {
        this.cars[i].visible = isBullet || steamPart !== null;
      }
    }
    this.whistleTimer = 0;
    if (!silent && this.initialized) {
      this.spawnNinjaSmokeBurst();
    }
  }

  public triggerWhistleSteam(): void {
    if (!this.initialized || this.trainStyle === 'shinkansen') return;
    this.whistleTimer = 1.55;
    this.whistlePuffCooldown = 0;
    this.spawnPuff(1.6, true);
  }

  public setHeadlampEnabled(enabled: boolean): void {
    this.headlamp.intensity = enabled ? 2.4 : 0;
  }

  public getCinematicState(): {
    ready: boolean;
    pos: THREE.Vector3;
    forward: THREE.Vector3;
    inTunnel: boolean;
    justTeleported: boolean;
  } {
    const justTeleported = this.teleportedFlag;
    this.teleportedFlag = false;
    return {
      ready: this.initialized && this.cars[0].visible,
      pos: this.cinePos,
      forward: this.cineForward,
      inTunnel: this.cineInTunnel,
      justTeleported,
    };
  }

  public getApproachEntryDir(
    tracks: TrackNetwork,
    targetGx: number,
    targetGz: number,
    targetLevel: number,
  ): DirKey | null {
    if (!this.initialized) return null;
    if (this.curGx === targetGx && this.curGz === targetGz && this.curLevel === targetLevel) {
      return this.entryDir;
    }

    let gx = this.curGx;
    let gz = this.curGz;
    let lvl = this.curLevel;
    let entry = this.entryDir;
    let exit = this.exitDir;
    const visited = new Set<string>();

    for (let step = 0; step < 48; step++) {
      const node = tracks.getNodeAt(gx, gz, lvl);
      if (!node) return null;
      const visitKey = `${gx},${gz},${lvl},${entry ?? ''}`;
      if (visited.has(visitKey)) return null;
      visited.add(visitKey);

      const exitDirKey = exit ?? tracks.chooseExitDir(node, entry)?.key ?? null;
      if (!exitDirKey) return null;
      const exitMeta = TRACK_DIRS.find((d) => d.key === exitDirKey);
      if (!exitMeta) return null;

      const nextNode = tracks.getConnectedNeighbor(node, exitMeta);
      if (!nextNode) return null;

      const nextEntry = exitMeta.opposite;
      if (nextNode.gx === targetGx && nextNode.gz === targetGz && nextNode.level === targetLevel) {
        return nextEntry;
      }

      gx = nextNode.gx;
      gz = nextNode.gz;
      lvl = nextNode.level;
      entry = nextEntry;
      exit = tracks.chooseExitDir(nextNode, nextEntry)?.key ?? null;
    }
    return null;
  }

  public update(
    dt: number,
    tracks: TrackNetwork,
    hasAdjacentStation?: (
      gx: number,
      gz: number,
      level: number,
      moveDx: number,
      moveDz: number,
    ) => boolean,
    onStationStop?: () => void,
  ): void {
    if (!this.hasStartPos) return;

    if (!this.initialized) {
      if (!this.tryInitialize(tracks)) {
        this.updateSteam(dt, false);
        return;
      }
    }

    let curNode = tracks.getNodeAt(this.curGx, this.curGz, this.curLevel);
    if (!curNode) {
      if (!this.stepBackToPreviousTrack(tracks)) {
        if (!this.relocateToNearestOrHide(tracks)) {
          this.updateSteam(dt, false);
          return;
        }
      }
      curNode = tracks.getNodeAt(this.curGx, this.curGz, this.curLevel);
      if (!curNode) {
        this.updateSteam(dt, false);
        return;
      }
    }

    // Re-check exit validity if tracks were edited
    if (this.exitDir) {
      const exitMeta = TRACK_DIRS.find((d) => d.key === this.exitDir)!;
      const isPortalExit =
        Boolean(curNode.portalLabel) &&
        tracks.getEdgeDir(curNode) === this.exitDir &&
        tracks.findPortalPartner(curNode) !== null;
      if (!tracks.getConnectedNeighbor(curNode, exitMeta) && !isPortalExit) {
        this.exitDir =
          tracks.chooseExitDir(curNode, this.entryDir)?.key ??
          (curNode.portalLabel && tracks.findPortalPartner(curNode)
            ? tracks.getEdgeDir(curNode)
            : null);
      }
    } else {
      const newExit = tracks.chooseExitDir(curNode, this.entryDir);
      if (newExit) {
        this.exitDir = newExit.key;
      } else if (curNode.portalLabel && tracks.findPortalPartner(curNode)) {
        const edgeDir = tracks.getEdgeDir(curNode);
        if (edgeDir && edgeDir !== this.entryDir) {
          this.exitDir = edgeDir;
        }
      }
    }

    let movedThisFrame = false;

    if (!this.paused && this.stationStopTimer > 0) {
      this.stationStopTimer = Math.max(0, this.stationStopTimer - dt);
    }

    // Smooth rail inertia when braking or accelerating back to cruising speed
    const targetSpeed = this.paused ? 0 : this.speed;
    if (this.currentSpeed > targetSpeed) {
      const decel = 1.15; // ~1.5s glide to a halt on steel rails
      this.currentSpeed = Math.max(targetSpeed, this.currentSpeed - decel * dt);
    } else if (this.currentSpeed < targetSpeed) {
      const accel = 1.35; // gentle steam pull-away
      this.currentSpeed = Math.min(targetSpeed, this.currentSpeed + accel * dt);
    }

    if (this.stationStopTimer <= 0 && this.currentSpeed > 0.001) {
      let remaining = this.currentSpeed * dt;
      while (remaining > 0.0001) {
        const node = tracks.getNodeAt(this.curGx, this.curGz, this.curLevel);
        if (!node) break;

        const { curve, length } = this.buildTileCurve(tracks, node, this.entryDir, this.exitDir);

        // Stop briefly at adjacent stations when passing tile center
        const curKey = `${this.curGx},${this.curGz},${this.curLevel}`;
        const travelDir = this.exitDir
          ? TRACK_DIRS.find((d) => d.key === this.exitDir)
          : undefined;
        const entryDirDef = this.entryDir
          ? TRACK_DIRS.find((d) => d.key === this.entryDir)
          : undefined;
        const moveDx = travelDir ? travelDir.dx : entryDirDef ? -entryDirDef.dx : 0;
        const moveDz = travelDir ? travelDir.dz : entryDirDef ? -entryDirDef.dz : 0;
        if (
          hasAdjacentStation &&
          hasAdjacentStation(this.curGx, this.curGz, this.curLevel, moveDx, moveDz)
        ) {
          const stopPoint = length * 0.5;
          if (
            this.lastStoppedTileKey !== curKey &&
            this.tileDist <= stopPoint &&
            this.tileDist + remaining >= stopPoint
          ) {
            const advance = stopPoint - this.tileDist;
            this.tileDist = stopPoint;
            this.totalDist += advance;
            this.recordTrailSample(curve, length);
            this.stationStopTimer = 2.0;
            this.lastStoppedTileKey = curKey;
            movedThisFrame = false;
            onStationStop?.();
            break;
          }
        } else if (this.lastStoppedTileKey !== '' && this.lastStoppedTileKey !== curKey) {
          this.lastStoppedTileKey = '';
        }

        if (!this.exitDir) {
          const stopDist = Math.min(length, 0.46);
          if (this.tileDist < stopDist - 0.001) {
            const advance = Math.min(remaining, stopDist - this.tileDist);
            this.tileDist += advance;
            this.totalDist += advance;
            movedThisFrame = true;
            this.recordTrailSample(curve, length);
          }
          break;
        }

        const distLeftOnTile = length - this.tileDist;
        if (remaining < distLeftOnTile) {
          this.tileDist += remaining;
          this.totalDist += remaining;
          movedThisFrame = true;
          this.recordTrailSample(curve, length);
          remaining = 0;
        } else {
          this.tileDist += distLeftOnTile;
          this.totalDist += distLeftOnTile;
          remaining -= distLeftOnTile;
          movedThisFrame = true;
          this.recordTrailSample(curve, length);

          const exitMeta = TRACK_DIRS.find((d) => d.key === this.exitDir)!;
          const nextNode = tracks.getConnectedNeighbor(node, exitMeta);
          if (!nextNode) {
            // Check letter-matched edge portal warp (e.g. A -> A, B -> B)
            const partner =
              node.portalLabel && tracks.getEdgeDir(node) === this.exitDir
                ? tracks.findPortalPartner(node)
                : null;
            const partnerEdge = partner ? tracks.getEdgeDir(partner) : null;
            if (partner && partnerEdge) {
              this.curGx = partner.gx;
              this.curGz = partner.gz;
              this.curLevel = partner.level;
              this.entryDir = partnerEdge;
              this.exitDir = tracks.chooseExitDir(partner, this.entryDir)?.key ?? null;
              this.tileDist = 0;
              this.teleportedFlag = true;
              continue;
            }
            this.exitDir = null;
            break;
          }
          this.curGx = nextNode.gx;
          this.curGz = nextNode.gz;
          this.curLevel = nextNode.level;
          this.entryDir = exitMeta.opposite;
          const nextExit = tracks.chooseExitDir(nextNode, this.entryDir);
          this.exitDir =
            nextExit?.key ??
            (nextNode.portalLabel && tracks.findPortalPartner(nextNode)
              ? tracks.getEdgeDir(nextNode)
              : null);
          this.tileDist = 0;
        }
      }
    }

    const activeNode = tracks.getNodeAt(this.curGx, this.curGz, this.curLevel);
    if (activeNode) {
      const { curve, length } = this.buildTileCurve(
        tracks,
        activeNode,
        this.entryDir,
        this.exitDir,
      );
      const u = THREE.MathUtils.clamp(this.tileDist / Math.max(0.001, length), 0, 1);
      const locoPos = curve.getPointAt(u);
      const locoTan = curve.getTangentAt(u).normalize();

      this.cinePos.copy(locoPos);
      this.cineForward.copy(locoTan);
      this.placeCar(this.cars[0], locoPos, locoTan);

      const offsets = this.trainStyle === 'shinkansen' ? this.shinkansenOffsets : this.steamOffsets;
      for (let i = 1; i < this.cars.length; i++) {
        if (i >= offsets.length) {
          this.cars[i].visible = false;
          continue;
        }
        this.cars[i].visible = true;
        const sample = this.sampleTrail(this.totalDist - offsets[i]);
        this.placeCar(this.cars[i], sample.pos, sample.forward);
      }

      let nextIsTunnel = false;
      if (this.exitDir) {
        const exitMeta = TRACK_DIRS.find((d) => d.key === this.exitDir);
        if (exitMeta) {
          const nb = tracks.getConnectedNeighbor(activeNode, exitMeta);
          if (nb?.isTunnel && u > 0.35) nextIsTunnel = true;
        }
      }
      this.cineInTunnel = Boolean(activeNode.isTunnel || nextIsTunnel);
    }

    const underCover =
      (activeNode?.isTunnel ?? false) ||
      tracks.getNodeAt(this.curGx, this.curGz, this.curLevel + 1)?.isWater === true;
    this.updateSteam(dt, movedThisFrame && !underCover, !this.paused && !underCover && this.stationStopTimer > 0);
  }

  private stepBackToPreviousTrack(tracks: TrackNetwork): boolean {
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const sample = this.trail[i];
      const node = tracks.getNodeNearWorldPos(sample.pos, 0.45);
      if (!node) continue;

      // Determine which edge the train entered this previous tile from
      let bestEntry: DirKey = 'W';
      let bestDot = -Infinity;
      for (const d of TRACK_DIRS) {
        const dot = d.dx * -sample.forward.x + d.dz * -sample.forward.z;
        if (dot > bestDot) {
          bestDot = dot;
          bestEntry = d.key;
        }
      }

      this.curGx = node.gx;
      this.curGz = node.gz;
      this.curLevel = node.level;
      this.entryDir = bestEntry;
      this.exitDir = tracks.chooseExitDir(node, this.entryDir)?.key ?? null;
      this.tileDist = this.exitDir ? 0.25 : 0.46;

      this.trail.length = i + 1;
      this.totalDist = sample.cumDist;
      return true;
    }
    return false;
  }

  public moveToNode(tracks: TrackNetwork, node: TrackNode): boolean {
    if (!node) return false;
    this.startPos.copy(node.worldPos);
    this.hasStartPos = true;
    return this.spawnAtNode(tracks, node);
  }

  private hideAndReset(): void {
    for (const car of this.cars) car.visible = false;
    this.initialized = false;
    this.trail.length = 0;
    this.stationStopTimer = 0;
    this.entryDir = null;
    this.exitDir = null;
  }

  private relocateToNearestOrHide(tracks: TrackNetwork): boolean {
    const all = Array.from(tracks.getAllNodes());
    if (all.length === 0) {
      this.hasStartPos = false;
      this.hideAndReset();
      return false;
    }

    const refPos =
      this.cars[0].position.lengthSq() > 0.0001 ? this.cars[0].position : this.startPos;
    let nearest: TrackNode = all[0];
    let bestDistSq = refPos.distanceToSquared(nearest.worldPos);
    for (let i = 1; i < all.length; i++) {
      const dSq = refPos.distanceToSquared(all[i].worldPos);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        nearest = all[i];
      }
    }

    this.startPos.copy(nearest.worldPos);
    return this.spawnAtNode(tracks, nearest);
  }

  private spawnAtNode(tracks: TrackNetwork, node: TrackNode): boolean {
    const firstExit = tracks.chooseExitDir(node, null);
    this.curGx = node.gx;
    this.curGz = node.gz;
    this.curLevel = node.level;
    this.entryDir = firstExit ? firstExit.opposite : 'W';
    this.exitDir = firstExit ? firstExit.key : null;
    this.stationStopTimer = 0;

    const { curve, length } = this.buildTileCurve(tracks, node, this.entryDir, this.exitDir);
    this.tileDist = length * 0.5;
    this.totalDist = 2.0;

    const u = THREE.MathUtils.clamp(this.tileDist / Math.max(0.001, length), 0, 1);
    const pos = curve.getPointAt(u);
    const tan = curve.getTangentAt(u).normalize();

    this.trail.length = 0;
    // Seed initial breadcrumb trail behind the locomotive so wagons start properly spaced
    for (let d = 1.6; d >= 0; d -= 0.05) {
      this.trail.push({
        pos: pos.clone().addScaledVector(tan, -d),
        forward: tan.clone(),
        cumDist: this.totalDist - d,
      });
    }

    for (const car of this.cars) car.visible = true;
    this.initialized = true;
    this.placeCar(this.cars[0], pos, tan);
    const offsets = this.trainStyle === 'shinkansen' ? this.shinkansenOffsets : this.steamOffsets;
    for (let i = 1; i < this.cars.length; i++) {
      if (i >= offsets.length) {
        this.cars[i].visible = false;
        continue;
      }
      const sample = this.sampleTrail(this.totalDist - offsets[i]);
      this.placeCar(this.cars[i], sample.pos, sample.forward);
    }
    return true;
  }

  private tryInitialize(tracks: TrackNetwork): boolean {
    let node = tracks.getNodeNearWorldPos(this.startPos, 1.2);
    if (!node) {
      const all = Array.from(tracks.getAllNodes());
      if (all.length === 0) return false;
      node = all[0];
      this.startPos.copy(node.worldPos);
    }
    return this.spawnAtNode(tracks, node);
  }

  private buildTileCurve(
    tracks: TrackNetwork,
    node: TrackNode,
    entryDir: DirKey | null,
    exitDir: DirKey | null,
  ): { curve: THREE.Curve<THREE.Vector3>; length: number } {
    const center = node.worldPos.clone();
    const pIn = entryDir
      ? tracks.getTileEdgePoint(node, entryDir)
      : center.clone().add(new THREE.Vector3(-0.5, 0, 0));

    if (!exitDir) {
      // Dead-end half-track stopping at center
      const line = new THREE.LineCurve3(pIn, center);
      return { curve: line, length: line.getLength() };
    }

    const pOut = tracks.getTileEdgePoint(node, exitDir);
    const bezier = new THREE.QuadraticBezierCurve3(pIn, center, pOut);
    return { curve: bezier, length: bezier.getLength() };
  }

  private recordTrailSample(curve: THREE.Curve<THREE.Vector3>, length: number): void {
    const last = this.trail[this.trail.length - 1];
    if (last && this.totalDist - last.cumDist < 0.03) return;

    const u = THREE.MathUtils.clamp(this.tileDist / Math.max(0.001, length), 0, 1);
    const pos = curve.getPointAt(u);
    const forward = curve.getTangentAt(u).normalize();
    this.trail.push({ pos, forward, cumDist: this.totalDist });

    while (this.trail.length > 180) {
      this.trail.shift();
    }
  }

  private sampleTrail(targetDist: number): { pos: THREE.Vector3; forward: THREE.Vector3 } {
    if (this.trail.length === 0) {
      return { pos: this.startPos.clone(), forward: new THREE.Vector3(1, 0, 0) };
    }
    if (targetDist <= this.trail[0].cumDist) {
      return this.trail[0];
    }
    const last = this.trail[this.trail.length - 1];
    if (targetDist >= last.cumDist) {
      return last;
    }

    for (let i = this.trail.length - 1; i > 0; i--) {
      const b = this.trail[i];
      const a = this.trail[i - 1];
      if (targetDist >= a.cumDist && targetDist <= b.cumDist) {
        // Avoid stretching cars across the middle of the map during a portal warp
        if (a.pos.distanceToSquared(b.pos) > 4.0) {
          return b;
        }
        const span = Math.max(0.0001, b.cumDist - a.cumDist);
        const alpha = (targetDist - a.cumDist) / span;
        return {
          pos: a.pos.clone().lerp(b.pos, alpha),
          forward: a.forward.clone().lerp(b.forward, alpha).normalize(),
        };
      }
    }
    return last;
  }

  private placeCar(car: THREE.Group, pos: THREE.Vector3, forward: THREE.Vector3): void {
    car.position.copy(pos);
    car.position.y += 0.05;
    car.lookAt(car.position.clone().add(forward));
  }

  private updateSteam(dt: number, emitting: boolean, idleWisp = false): void {
    if (this.trainStyle === 'steam') {
      if (this.whistleTimer > 0) {
        this.whistleTimer = Math.max(0, this.whistleTimer - dt);
        const inBlast =
          this.whistleTimer > 1.03 || (this.whistleTimer < 0.85 && this.whistleTimer > 0.04);
        if (inBlast) {
          this.whistlePuffCooldown -= dt;
          if (this.whistlePuffCooldown <= 0) {
            this.whistlePuffCooldown = 0.085;
            this.spawnPuff(1.65, true);
          }
        }
      }

      const interval = emitting ? 0.042 : idleWisp ? 0.45 : 0;
      if (interval > 0) {
        this.puffTimer += dt;
        if (this.puffTimer >= interval) {
          this.puffTimer = 0;
          this.spawnPuff(emitting ? 1 : 0.6);
        }
      }
    }

    for (const p of this.steamPuffs) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = p.age / p.maxAge;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;

      // Solid connected plume near chimney that swells, then breaks into small shrinking wisps
      const scale =
        (t < 0.52
          ? 0.55 + (t / 0.52) * 1.65
          : Math.max(0.02, 2.2 * Math.pow(1 - (t - 0.52) / 0.48, 1.35))) * p.scaleMult;
      p.mesh.scale.setScalar(scale);
    }
  }

  /**
   * Dramatic cozy ninja smoke bomb ("POOF!") exploding across all 3 cars when swapping train models.
   */
  private spawnNinjaSmokeBurst(): void {
    // Clear older trail puffs first so the whole pool is available for a thick instant burst
    for (const p of this.steamPuffs) {
      p.active = false;
      p.mesh.visible = false;
    }
    const visibleCount = this.cars.filter((c) => c.visible).length || 3;
    const perCar = Math.max(6, Math.floor(this.steamPuffs.length / visibleCount));
    let idx = 0;
    const carWorld = new THREE.Vector3();
    for (const car of this.cars) {
      if (!car.visible) continue;
      car.getWorldPosition(carWorld);
      this.group.worldToLocal(carWorld);
      for (let k = 0; k < perCar && idx < this.steamPuffs.length; k++) {
        const puff = this.steamPuffs[idx++];
        const angle = (k / perCar) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const elev = (Math.random() - 0.15) * 0.85;
        const speed = 0.55 + Math.random() * 0.65;
        puff.active = true;
        puff.age = 0;
        puff.maxAge = 0.78 + Math.random() * 0.36;
        puff.scaleMult = 2.15 + Math.random() * 1.15;
        puff.mesh.position.set(
          carWorld.x + (Math.random() - 0.5) * 0.22,
          carWorld.y + 0.18 + (Math.random() - 0.5) * 0.12,
          carWorld.z + (Math.random() - 0.5) * 0.26,
        );
        puff.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
        puff.mesh.scale.setScalar(1.4 * puff.scaleMult);
        puff.mesh.visible = true;
        puff.vel.set(
          Math.cos(angle) * speed,
          0.32 + Math.max(0, elev) * 0.55,
          Math.sin(angle) * speed,
        );
        puff.rotVel.set(
          (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.4,
        );
      }
    }
  }

  private spawnPuff(strength = 1, isWhistle = false): void {
    const puff = this.steamPuffs.find((p) => !p.active);
    if (!puff) return;

    const worldPos = new THREE.Vector3();
    this.chimneyAnchor.getWorldPosition(worldPos);
    this.group.worldToLocal(worldPos);

    puff.active = true;
    puff.age = 0;
    puff.maxAge = isWhistle
      ? 1.7 + Math.random() * 0.25
      : (1.35 + Math.random() * 0.3) * (0.75 + 0.25 * strength);
    puff.scaleMult = isWhistle ? 2.15 : 1.0;
    puff.mesh.position.copy(worldPos);
    puff.mesh.position.y -= 0.015;
    puff.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    puff.mesh.scale.setScalar(0.55 * puff.scaleMult);
    puff.mesh.visible = true;
    puff.vel.set(
      (Math.random() - 0.5) * (isWhistle ? 0.14 : 0.04),
      (isWhistle ? 0.55 : 0.22 + Math.random() * 0.06) * (0.75 + 0.25 * strength),
      (Math.random() - 0.5) * (isWhistle ? 0.14 : 0.04),
    );
    puff.rotVel.set(
      (Math.random() - 0.5) * 0.25,
      (Math.random() - 0.5) * 0.25,
      (Math.random() - 0.5) * 0.25,
    );
  }
}
