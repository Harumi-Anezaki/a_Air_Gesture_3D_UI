import * as THREE from 'three';
import { COLORS, GLOBE, RING } from '../config/sceneConfig';
import { createHaloMaterial } from './materials';

const TAU = Math.PI * 2;
const DUST_COUNT = 320;
const FLOOR_Y = -GLOBE.radius * 1.42;

/** 地球儀とパネルを取り巻く舞台。背景の明かり、投影台、パネルの軌道、漂う粒 */
export class Stage {
  public readonly backdrop = new THREE.Group();
  /** パネルの軌道。輪と一緒に傾き、回る */
  public readonly rail = new THREE.Group();
  private readonly dust: THREE.Points;
  private readonly halo: THREE.Mesh;

  constructor() {
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), createHaloMaterial(COLORS.lineDim, 0.07));
    this.dust = createDust();
    this.backdrop.add(this.halo, this.dust, createProjector());
    // 粒や軌道の線がパネルの文字に重ならないよう、必ずパネルより先に描く
    this.backdrop.renderOrder = -2;
    this.rail.renderOrder = -1;

    this.rail.add(
      circle(RING.radius, 0.5),
      circle(RING.radius * 1.035, 0.16),
      ticks(RING.radius * 0.985, RING.radius * 0.96, 120, 0.3),
      ticks(RING.radius * 0.985, RING.radius * 0.935, 12, 0.85),
    );
  }

  public update(camera: THREE.Camera, yaw: number, seconds: number): void {
    this.halo.quaternion.copy(camera.quaternion);
    // 遠くの粒は少しだけ回し、地球儀との速さの差で奥行きを出す
    this.dust.rotation.y = yaw * 0.12 + seconds * 0.004;
  }
}

function lineMaterial(opacity: number, color: string = COLORS.line): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function circle(radius: number, opacity: number, y = 0, color?: string): THREE.LineLoop {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < 180; i++) {
    const angle = (i / 180) * TAU;
    points.push(new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius));
  }
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), lineMaterial(opacity, color));
}

function ticks(from: number, to: number, count: number, opacity: number, y = 0): THREE.LineSegments {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU;
    for (const radius of [from, to]) {
      points.push(new THREE.Vector3(Math.sin(angle) * radius, y, Math.cos(angle) * radius));
    }
  }
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), lineMaterial(opacity));
}

/** 地球儀の下の投影台と、そこから上がる光 */
function createProjector(): THREE.Group {
  const group = new THREE.Group();
  group.add(
    circle(0.55, 0.7, FLOOR_Y, COLORS.lineBright),
    circle(0.95, 0.3, FLOOR_Y),
    circle(1.5, 0.2, FLOOR_Y),
    ticks(1.42, 1.3, 48, 0.35, FLOOR_Y),
  );
  const beamHeight = -FLOOR_Y - GLOBE.radius * 0.55;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(GLOBE.radius * 0.82, 0.55, beamHeight, 64, 1, true),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(COLORS.line) } },
      vertexShader: /* glsl */ `
        varying float vHeight;
        void main() {
          vHeight = uv.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vHeight;
        void main() {
          // 縁では補間の誤差で 1 を超えることがあり、負の数の累乗は不正な値になるため、0 で止める
          gl_FragColor = vec4(uColor, 0.13 * pow(max(0.0, 1.0 - vHeight), 1.8));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  beam.position.y = FLOOR_Y + beamHeight / 2;
  group.add(beam);
  return group;
}

function createDust(): THREE.Points {
  const positions: number[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < DUST_COUNT; i++) {
    // 規則的な並びに見えないよう、半径と高さを別々の周期でずらす
    const radius = 7 + ((i * 7.31) % 9);
    const height = (((i * 3.17) % 10) - 5) * 1.3;
    positions.push(Math.sin(i * golden) * radius, height, Math.cos(i * golden) * radius);
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: COLORS.lineBright,
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}
