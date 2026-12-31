import * as THREE from 'three';
import { COLORS, PANEL } from '../config/sceneConfig';
import type { MockMetrics } from '../data/mockMetrics';
import { smoothingFactor } from '../gesture/smoothing';
import { SHARED_UNIFORMS } from './materials';
import type { PanelDesign } from './panels';
import { Pen } from './panels/pen';

const FADE_MS = 140;
/** 拡大の途中で、文字の少ない図から詳しい図に切り替える時点 */
const DETAIL_THRESHOLD = 0.5;

/** パネルの中身を描く 2D の Canvas と、それを写すテクスチャの組 */
class Sheet {
  public readonly texture: THREE.CanvasTexture;
  public readonly pen: Pen;

  constructor(detail: boolean, anisotropy: number) {
    const scale = detail ? 1 : PANEL.compactScale;
    const canvas = document.createElement('canvas');
    canvas.width = PANEL.drawWidth * scale;
    canvas.height = PANEL.drawHeight * scale;
    // GPU 上の Canvas をテクスチャに写すと、GPU の処理が 1 回 10ms 以上増える。
    // willReadFrequently を付けると CPU 側に置かれ、この負荷がなくなる
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available');
    ctx.scale(scale, scale);
    this.pen = new Pen(ctx, PANEL.drawWidth, PANEL.drawHeight, detail);

    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.anisotropy = anisotropy;
  }
}

/** 空中に浮かぶ情報パネル 1 枚。中身は 2D の Canvas に描き、枠と光はシェーダーで付ける */
export class HoloPanel {
  public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** 目標の濃さ（0〜1） */
  public targetOpacity = 1;
  /** 目標の注目度。0 = 通常、1 = 手で触れている。枠が寒色から暖色に変わる */
  public targetFocus = 0;
  /** 拡大の進み具合（0〜1） */
  public expansion = 0;

  private readonly compact: Sheet;
  /** 初めて拡大したときに用意する */
  private detail: Sheet | null = null;
  private drawnAt = -Infinity;
  private drawnDetail = false;

  constructor(
    public readonly design: PanelDesign,
    private readonly anisotropy: number,
  ) {
    this.compact = new Sheet(false, anisotropy);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.width, PANEL.height), createMaterial(this.compact.texture));
    this.mesh.name = design.name;
  }

  private get wantsDetail(): boolean {
    return this.expansion > DETAIL_THRESHOLD;
  }

  /** 描き直しがどれだけ遅れているか。1 で予定の時刻、Infinity ならすぐに描く必要がある */
  public overdue(now: number): number {
    if (this.wantsDetail !== this.drawnDetail) return Infinity;
    const { compact, detail } = this.design.refreshMs;
    return (now - this.drawnAt) / (this.drawnDetail ? detail : compact);
  }

  public redraw(metrics: MockMetrics, now: number): void {
    this.drawnAt = now;
    this.drawnDetail = this.wantsDetail;
    const sheet = this.drawnDetail ? (this.detail ??= new Sheet(true, this.anisotropy)) : this.compact;
    this.design.draw(sheet.pen, metrics);
    sheet.texture.needsUpdate = true;
    const { uMap } = this.mesh.material.uniforms;
    if (uMap) uMap.value = sheet.texture;
  }

  public animate(dtMs: number): void {
    const k = smoothingFactor(dtMs, FADE_MS);
    const { uOpacity, uFocus, uExpansion } = this.mesh.material.uniforms;
    if (uOpacity) uOpacity.value += (this.targetOpacity - uOpacity.value) * k;
    if (uFocus) uFocus.value += (this.targetFocus - uFocus.value) * k;
    if (uExpansion) uExpansion.value = this.expansion;
  }
}

function createMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: SHARED_UNIFORMS.uTime,
      uMap: { value: map },
      uSize: { value: new THREE.Vector2(PANEL.width, PANEL.height) },
      uOpacity: { value: 0 },
      uFocus: { value: 0 },
      uExpansion: { value: 0 },
      uCool: { value: new THREE.Color(COLORS.line) },
      uWarm: { value: new THREE.Color(COLORS.hand) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec2 uSize;
      uniform float uOpacity;
      uniform float uFocus;
      uniform float uExpansion;
      uniform float uTime;
      uniform vec3 uCool;
      uniform vec3 uWarm;
      varying vec2 vUv;

      const float CORNER = 0.075;

      /** 角丸の四角形の縁までの距離。内側が負 */
      float distanceToEdge(vec2 p, vec2 halfSize, float radius) {
        vec2 q = abs(p) - halfSize + radius;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
      }

      void main() {
        vec2 p = (vUv - 0.5) * uSize;
        float d = distanceToEdge(p, uSize * 0.5 - 0.01, CORNER);
        float aa = fwidth(d);
        float inside = 1.0 - smoothstep(-aa, aa, d);

        vec3 content = texture2D(uMap, vUv).rgb;
        float ink = smoothstep(0.03, 0.25, max(content.r, max(content.g, content.b)));

        // ゆっくり降りる光の帯。投影された映像らしさを、文字を邪魔しない弱さで足す
        float sweep = fract(uTime * 0.11) * 1.6 - 0.3;
        float band = smoothstep(0.12, 0.0, abs((1.0 - vUv.y) - sweep)) * 0.05;

        // 寒色と暖色の中間は濁って見えるため、少し触れただけで暖色に切り替え、注目度は明るさで表す
        float warm = smoothstep(0.0, 0.35, uFocus);
        vec3 frameColor = mix(uCool * 0.6, uWarm * (0.55 + 0.45 * uFocus), warm);
        // 拡大すると枠と光も一緒に太るため、その分だけ細く弱くする
        float frameWidth = mix(0.004, 0.0018, uExpansion);
        float frame = 1.0 - smoothstep(frameWidth, frameWidth + aa, abs(d + frameWidth * 1.5));
        float glow = exp(d * mix(16.0, 46.0, uExpansion)) * uFocus * mix(0.4, 0.22, uExpansion);

        vec3 color = content + uCool * band + frameColor * glow;
        color = mix(color, frameColor, frame);
        // 合成は明るさに比例した値で行うため、見た目の透け具合は、この値から受ける印象よりずっと強い
        float fill = mix(0.92, 0.985, uExpansion);
        float alpha = max(mix(fill, 1.0, ink), frame);
        gl_FragColor = vec4(color, alpha * inside * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}
