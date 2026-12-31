import * as THREE from 'three';

/** すべての材質で共有する値。1 か所を書き換えると全体に反映される */
export const SHARED_UNIFORMS = {
  /** 起動からの秒数 */
  uTime: { value: 0 },
  /** 描画先の高さ（ピクセル）。点の大きさを空間の長さにそろえるために使う */
  uViewportHeight: { value: 1 },
};

const POINT_SIZE_GLSL = /* glsl */ `
  uniform float uViewportHeight;
  /** 空間の長さ size を、今の奥行きでのピクセル数に直す */
  float pixelsOf(float size, float depth) {
    return max(1.0, size * projectionMatrix[1][1] * uViewportHeight * 0.5 / depth);
  }
`;

interface GlobeInk {
  color: string;
  opacity: number;
  /** 裏側に回った部分の濃さ（手前を 1 とする） */
  back: number;
  /** 点として描くときの直径 */
  pointSize?: number;
}

/** 球面の線と点。裏側に回った部分を暗くして、前後関係が分かるようにする */
export function createGlobeInk({ color, opacity, back, pointSize }: GlobeInk): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...SHARED_UNIFORMS,
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uBack: { value: back },
      uPointSize: { value: pointSize ?? 0 },
    },
    defines: pointSize ? { AS_POINTS: '' } : {},
    vertexShader: /* glsl */ `
      ${POINT_SIZE_GLSL}
      uniform float uPointSize;
      varying float vFacing;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec3 outward = normalize(mat3(modelMatrix) * position);
        vFacing = dot(outward, normalize(cameraPosition - world.xyz));
        gl_Position = projectionMatrix * viewMatrix * world;
        #ifdef AS_POINTS
          gl_PointSize = pixelsOf(uPointSize, gl_Position.w);
        #endif
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uBack;
      varying float vFacing;
      void main() {
        #ifdef AS_POINTS
          if (length(gl_PointCoord - 0.5) > 0.5) discard;
        #endif
        float front = smoothstep(-0.1, 0.4, vFacing);
        gl_FragColor = vec4(uColor, uOpacity * mix(uBack, 1.0, front));
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 球の縁だけが光る薄い膜 */
export function createRimMaterial(color: string, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vToCamera;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vToCamera = normalize(-view.xyz);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec3 vNormalView;
      varying vec3 vToCamera;
      void main() {
        float rim = pow(max(0.0, 1.0 - abs(dot(normalize(vNormalView), normalize(vToCamera)))), 3.2);
        gl_FragColor = vec4(uColor, rim * uStrength);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 弧の上を光の粒が流れる線。頂点ごとに、弧の始点からの割合 aProgress を持たせる */
export function createFlowMaterial(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...SHARED_UNIFORMS, uColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      attribute float aProgress;
      attribute float aPhase;
      varying float vProgress;
      varying float vPhase;
      varying float vFacing;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vProgress = aProgress;
        vPhase = aPhase;
        vFacing = dot(normalize(mat3(modelMatrix) * position), normalize(cameraPosition - world.xyz));
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      varying float vProgress;
      varying float vPhase;
      varying float vFacing;
      void main() {
        float head = fract(uTime * 0.22 + vPhase) * 1.3;
        float behind = head - vProgress;
        float trail = behind > 0.0 ? exp(-behind * 11.0) : 0.0;
        float front = mix(0.15, 1.0, smoothstep(-0.15, 0.35, vFacing));
        gl_FragColor = vec4(uColor, (0.16 + trail) * front);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** 中心から外へ薄れる円形の光。背景の明かりに使う */
export function createHaloMaterial(color: string, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float glow = pow(max(0.0, 1.0 - r), 2.4) * uStrength;
        // 暗い階調の縞を目立たなくするための、ごく弱い粒状の揺らぎ
        float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        gl_FragColor = vec4(uColor, max(0.0, glow + grain * 0.006));
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
}
