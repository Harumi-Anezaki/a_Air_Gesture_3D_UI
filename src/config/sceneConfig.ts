/**
 * 3D 空間の配色と配置。
 *
 * 配色の決まり：表示されている物は寒色（青の濃淡）、利用者の手が触れている物は暖色にする。
 * 暖色はカーソル・選択中の枠・ズームの線だけに使い、グラフの系列には使わない。
 */
export const COLORS = {
  background: '#04080d',
  /** 立体の線。明るいほど手前・重要 */
  lineDim: '#1b64be',
  line: '#338ced',
  lineBright: '#9dc8f7',
  /** 利用者の手 */
  hand: '#ff9d5c',
  panelSurface: '#081420',
} as const;

/** パネルの中のグラフと文字の色。明度差と色覚特性の検査を、パネルの地色に対して通した値 */
export const CHART = {
  surface: COLORS.panelSurface,
  /** わずかに青い白。純白に近いと、発光のにじみが茶色く見える */
  textPrimary: '#d9e9ff',
  textSecondary: '#93a9ba',
  grid: '#1a2c3b',
  axis: '#35495a',
  series1: '#338ced',
  series2: '#00a888',
  /** メーターの地。系列 1 と同じ青の暗い段階 */
  track: '#123253',
  good: '#0aac23',
  warning: '#fbb315',
  critical: '#dc3c3d',
} as const;

export const GLOBE = {
  radius: 2.1,
  /** 自転の速さ（ラジアン/秒） */
  idleSpin: 0.035,
} as const;

export const RING = {
  radius: 4.5,
  /** 手前を下げ、奥を上げる傾き。手前のパネルが地球儀や奥のパネルを隠さないようにする */
  tilt: 0.28,
  /** 周回の速さ（ラジアン/秒） */
  orbitSpeed: 0.045,
  /**
   * 地球儀の回転に対して、パネルの輪が回る割合。
   * 1 にすると、狙ったパネルが手から逃げてしまう。
   */
  spinShare: 0.35,
} as const;

export const PANEL = {
  width: 2.5,
  height: 1.5625,
  /** 中身を描くときの座標の範囲。拡大中は、この大きさのまま描く */
  drawWidth: 1200,
  drawHeight: 750,
  /** 周回中の、絵の細かさ。小さく映るため、描く手間と GPU へ送る量を減らす */
  compactScale: 2 / 3,
  /** 当たり判定を見た目より広げる倍率 */
  hitScale: 1.12,
  /** 拡大したとき、画面の高さと幅に占める割合の上限 */
  expandedHeight: 0.64,
  expandedWidth: 0.86,
  /** 画面の右側が隠れているとき、残りの幅がこの割合以上あれば、拡大したパネルをその中央に置く */
  minReadableWidth: 0.6,
  /** 拡大したパネルを置く、カメラからの距離 */
  expandedDistance: 4.2,
} as const;

export const VIEW = {
  fov: 42,
  baseDistance: 11.6,
  /** カメラの高さ。わずかに見下ろす */
  elevation: 1.5,
  /** これより横長でない画面では、輪が収まるまでカメラを引く */
  fitAspect: 1.55,
  minZoom: 0.6,
  maxZoom: 1.8,
  /** 起動時に日本が正面に来る向き */
  homeYaw: -2.3,
  homePitch: 0.42,
  minPitch: -0.7,
  maxPitch: 1.1,
} as const;
