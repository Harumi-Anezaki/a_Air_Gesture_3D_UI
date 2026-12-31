import * as THREE from 'three';
import { COLORS, GLOBE } from '../config/sceneConfig';
import earth from '../data/earth.json';
import type { Region } from '../data/mockMetrics';
import { createFlowMaterial, createGlobeInk, createRimMaterial } from './materials';

const DEG = Math.PI / 180;
const GRID_STEP = 15;
/** 緯線・経線を折れ線で近似する間隔（度） */
const GRID_DETAIL = 3;
const ARC_POINTS = 56;
/** 弧の高さの上限（半径に対する割合）。地球の反対側まで届く弧が、高く伸びすぎないようにする */
const ARC_MAX_HEIGHT = 0.2;

/** 発光する地球儀。緯線・経線、海岸線、陸地の点、都市を結ぶ弧、中心のデータコアからなる */
export class Globe {
  public readonly group = new THREE.Group();
  private readonly surface = new THREE.Group();
  private readonly core = new THREE.Group();

  constructor(regions: readonly Region[]) {
    const { radius } = GLOBE;
    this.surface.add(
      new THREE.LineSegments(gridGeometry(radius), createGlobeInk({ color: COLORS.lineDim, opacity: 0.5, back: 0.3 })),
      new THREE.LineSegments(coastGeometry(radius), createGlobeInk({ color: COLORS.lineBright, opacity: 0.95, back: 0.16 })),
      new THREE.Points(landGeometry(radius), createGlobeInk({ color: COLORS.line, opacity: 0.75, back: 0.14, pointSize: 0.026 })),
      new THREE.Points(cityGeometry(regions, radius), createGlobeInk({ color: '#ffffff', opacity: 1, back: 0.1, pointSize: 0.085 })),
      new THREE.LineSegments(arcGeometry(regions, radius), createFlowMaterial(COLORS.lineBright)),
    );
    this.buildCore();
    const rim = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.015, 64, 40), createRimMaterial(COLORS.line, 0.55));
    this.group.add(this.surface, this.core, rim);
  }

  public update(yaw: number, pitch: number, seconds: number): void {
    this.surface.rotation.set(pitch, yaw, 0);
    this.core.rotation.set(pitch * 0.5 + seconds * 0.11, -seconds * 0.23, 0);
    const pulse = 1 + 0.035 * Math.sin(seconds * 1.7);
    this.core.scale.setScalar(pulse);
  }

  private buildCore(): void {
    const outer = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.62, 1)),
      new THREE.LineBasicMaterial({
        color: COLORS.line,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const inner = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.3, 0)),
      new THREE.LineBasicMaterial({
        color: COLORS.lineBright,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.core.add(outer, inner);
  }
}

/** 緯度・経度（度）を球面上の位置に直す。経度 0 度が正面、東が右 */
function onSphere(lat: number, lon: number, radius: number, target = new THREE.Vector3()): THREE.Vector3 {
  const phi = lat * DEG;
  const lambda = lon * DEG;
  return target.set(
    radius * Math.cos(phi) * Math.sin(lambda),
    radius * Math.sin(phi),
    radius * Math.cos(phi) * Math.cos(lambda),
  );
}

function toGeometry(positions: number[]): THREE.BufferGeometry {
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
}

/** 折れ線を、LineSegments 用の 2 点ずつの並びに変換して加える */
function addPolyline(positions: number[], points: readonly THREE.Vector3[]): void {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
}

function gridGeometry(radius: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let lat = -90 + GRID_STEP; lat < 90; lat += GRID_STEP) {
    addPolyline(positions, range(-180, 180, GRID_DETAIL).map((lon) => onSphere(lat, lon, radius)));
  }
  for (let lon = -180; lon < 180; lon += GRID_STEP) {
    // 極に線が集まって白くつぶれないよう、30 度おきの経線だけを極まで伸ばす
    const reach = lon % 30 === 0 ? 90 : 90 - GRID_STEP;
    addPolyline(positions, range(-reach, reach, GRID_DETAIL).map((lat) => onSphere(lat, lon, radius)));
  }
  return toGeometry(positions);
}

/** 海岸線。データは [経度, 緯度, 差分, 差分, ...]（0.1 度単位） */
function coastGeometry(radius: number): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const line of earth.coast) {
    let lon = 0;
    let lat = 0;
    const points: THREE.Vector3[] = [];
    for (let i = 0; i + 1 < line.length; i += 2) {
      lon += line[i] ?? 0;
      lat += line[i + 1] ?? 0;
      points.push(onSphere(lat / 10, lon / 10, radius * 1.002));
    }
    addPolyline(positions, points);
  }
  return toGeometry(positions);
}

/** 陸地の点。球面に均等に並べた点のうち、陸地にあたるものだけを 1 ビットずつ記録してある */
function landGeometry(radius: number): THREE.BufferGeometry {
  const mask = Uint8Array.from(atob(earth.landMask), (char) => char.charCodeAt(0));
  const golden = 180 * (3 - Math.sqrt(5));
  const positions: number[] = [];
  for (let i = 0; i < earth.dotCount; i++) {
    if (!((mask[i >> 3] ?? 0) & (1 << (i & 7)))) continue;
    const lat = Math.asin(1 - (2 * (i + 0.5)) / earth.dotCount) / DEG;
    const lon = ((i * golden) % 360) - 180;
    const point = onSphere(lat, lon, radius);
    positions.push(point.x, point.y, point.z);
  }
  return toGeometry(positions);
}

function cityGeometry(regions: readonly Region[], radius: number): THREE.BufferGeometry {
  return toGeometry(regions.flatMap(({ lat, lon }) => onSphere(lat, lon, radius * 1.006).toArray()));
}

/** 先頭の地域と、ほかの地域を結ぶ弧 */
function arcGeometry(regions: readonly Region[], radius: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const progress: number[] = [];
  const phase: number[] = [];
  const [home, ...others] = regions;
  if (!home) return toGeometry(positions);
  const from = onSphere(home.lat, home.lon, 1);
  others.forEach((region, index) => {
    const to = onSphere(region.lat, region.lon, 1);
    const angle = from.angleTo(to);
    const axis = new THREE.Vector3().crossVectors(from, to).normalize();
    const peak = Math.min(ARC_MAX_HEIGHT, angle * 0.14);
    const points = range(0, ARC_POINTS, 1).map((i) => {
      const t = i / ARC_POINTS;
      const height = 1.006 + Math.sin(Math.PI * t) * peak;
      return from.clone().applyAxisAngle(axis, angle * t).multiplyScalar(radius * height);
    });
    addPolyline(positions, points);
    for (let i = 0; i < ARC_POINTS; i++) {
      progress.push(i / ARC_POINTS, (i + 1) / ARC_POINTS);
      phase.push(index / others.length, index / others.length);
    }
  });
  return toGeometry(positions)
    .setAttribute('aProgress', new THREE.Float32BufferAttribute(progress, 1))
    .setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
}

function range(from: number, to: number, step: number): number[] {
  const values: number[] = [];
  for (let value = from; value <= to; value += step) values.push(value);
  return values;
}
