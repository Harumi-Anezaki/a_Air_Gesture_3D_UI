# AGENTS.md

AIエージェントおよび開発者向けのプロジェクト共通規約です。コードやドキュメントを変更する前に、本ファイルと `docs/` 配下を必ず確認してください。

---

## 1. Project Core（地図と絶対制約）

### プロジェクト概要
- **名称**：`a_Air_Gesture_3D_UI`（画面表示名：`Air Gesture 3D UI`）
- **種別**：`standard`（Webカメラに映した手の動きで、3Dホログラム風の空間を操作するブラウザ完結の Web アプリ）
- **技術スタック**：TypeScript（`strict: true`）+ Vite + Three.js（WebGL 2）+ MediaPipe Tasks Vision（HandLandmarker。Web Worker の中で実行）+ Vitest
- **外部通信**：なし。カメラ映像は保存も送信もしない。検出モデルと WASM も同梱し、アプリと同じ配信元からだけ読み込む
- **API キー・環境変数**：使わない

### 処理の流れ
1. **入力**：`HandInput`（カメラ）か `MouseInput`（マウス）が、手の状態を共通の形（`HandState`）にそろえて渡す。
2. **判定**：`GestureRecognizer` が、操作の種類（`GestureKind`）と出来事（`GestureEvent`）を決める。
3. **反映**：`InteractionController` が、`ViewMotion`（回転・ズーム・リセット）と `PanelRing`（選択・ドラッグ・拡大）に割り当てる。
4. **描画**：`HologramScene` が 3D 空間を、`src/ui/` がカーソルとデバッグ表示を描く。

カメラでの検出（毎秒 15〜20 回ほど）と描画（毎秒 60 回）は、別々に進む。検出は Web Worker の中で行い、描画を止めない。

### ディレクトリ構成
```text
.
├── .gitignore                        # 環境変数・ビルド生成物・一時ファイルの除外設定
├── AGENTS.md                         # 本ファイル（プロジェクト地図・絶対制約・実装規約）
├── README.md / README.ja.md / README.zh-CN.md  # 英・日・中の3言語同期 README
├── index.html                        # 画面の骨組み。外部通信を禁止する CSP もここで宣言
├── package.json / package-lock.json  # 依存パッケージ（すべて版を固定）・npm スクリプト
├── tsconfig.json / vite.config.ts    # TypeScript・Vite・Vitest の設定
├── docs/
│   ├── SPEC.md                       # 実装済み機能・画面・操作・判定条件・保存データの正本
│   ├── DECISIONS.md                  # 設計判断ログ・Non-Goals・改善バックログ
│   ├── VERIFY.md                     # 変更後の動作確認・スモークテスト手順
│   ├── demo/                         # README 用デモの録画シナリオ
│   └── images/                       # README に載せるデモ GIF
├── public/models/                    # 手の検出モデル（約7.8MB）とライセンス
├── src/
│   ├── main.ts                       # 起動、操作方法の切り替え、メインループ
│   ├── config/
│   │   ├── gestureConfig.ts          # ジェスチャー判定のしきい値（すべてここに集約）
│   │   ├── sceneConfig.ts            # 3D 空間の配色と配置
│   │   └── storageKeys.ts            # localStorage のキーと読み書き
│   ├── tracking/
│   │   ├── cameraStream.ts           # カメラの取得・切り替え・エラーの分類
│   │   ├── handTracker.ts            # Worker の起動（Blob 経由）と、映像の受け渡し
│   │   ├── handTracker.worker.ts     # MediaPipe による手の検出
│   │   └── trackingTypes.ts          # 検出結果と、Worker とのやり取りの型
│   ├── gesture/
│   │   ├── handMetrics.ts            # 手の21点から、ピンチ比・指の伸び・手の中心を計算
│   │   ├── handTracks.ts             # 同じ手の追跡。平滑化とデバウンスを手ごとに適用
│   │   ├── smoothing.ts              # One Euro フィルタと指数移動平均
│   │   ├── debounce.ts               # 一定時間続いた時だけ切り替わる判定
│   │   └── gestureRecognizer.ts      # 操作の種類と出来事を決める状態遷移
│   ├── input/
│   │   ├── inputTypes.ts             # 手とマウスに共通の入力の形
│   │   ├── handInput.ts              # カメラの手
│   │   └── mouseInput.ts             # マウス（カメラを使わないフォールバック）
│   ├── interaction/
│   │   ├── interactionController.ts  # 操作を、回転・パネル・ズーム・リセットに割り当て
│   │   └── viewMotion.ts             # 地球儀の向き、パネルの輪の回転、ズーム
│   ├── scene/
│   │   ├── hologramScene.ts          # レンダラ、カメラ、発光処理
│   │   ├── globe.ts                  # 地球儀（経緯線・海岸線・都市を結ぶ弧・中心のコア）
│   │   ├── stage.ts                  # 背景の明かり、投影台、パネルの軌道
│   │   ├── materials.ts              # 地球儀と背景のシェーダー
│   │   ├── panelRing.ts              # 周回するパネルの配置・選択・ドラッグ・拡大
│   │   ├── holoPanel.ts              # パネル1枚（2D Canvas の絵と、枠の光）
│   │   ├── resolutionGovernor.ts     # 描画が遅い時に解像度を下げ、余裕が戻れば上げる
│   │   └── panels/                   # 6種類のパネルの中身と、共通の描画道具（pen.ts）
│   ├── data/
│   │   ├── mockMetrics.ts            # パネルに表示するダミーの数値
│   │   ├── earth.json                # 海岸線と陸地（Natural Earth）
│   │   └── handGlyphs.json           # 操作ガイドの手の図
│   ├── ui/
│   │   ├── startScreen.ts            # 開始画面と、カメラのエラー文言
│   │   ├── gestureGuide.ts           # 操作ガイド
│   │   ├── debugPanel.ts             # 右下のデバッグ表示（映像・骨格・ジェスチャー名・FPS）
│   │   ├── cursorLayer.ts            # カーソル
│   │   └── toast.ts / rateMeter.ts / dom.ts  # 短い知らせ、FPS の計測、要素の取り出し
│   └── styles/                       # main.css が、ほかのファイルを決まった順に読み込む
└── tests/                            # 判定・追跡・平滑化・外部送信の混入を調べる自動テスト
```

### 詳細ドキュメント参照先
- **機能・画面・操作・判定条件・保存データの仕様**：`docs/SPEC.md`
- **設計判断・Non-Goals（実装しない機能）・改善バックログ**：`docs/DECISIONS.md`
- **変更後の動作確認・スモークテスト手順**：`docs/VERIFY.md`

### 絶対禁止事項（Guardrails）
1. **カメラ映像と手の座標を外部へ送らない**：送信・録画・書き出しの処理を書かない。ライブラリ・モデル・フォントを、外部の CDN から読み込む処理も書かない。
2. **通信の制限を緩めない**：`index.html` の CSP、Worker を Blob から起動する仕組み（`src/tracking/handTracker.ts`）、`tests/privacy.test.ts` は、エラーやテストの失敗を消すために弱めない。理由は `docs/DECISIONS.md` の D-003 にある。
3. **`@mediapipe/tasks-vision` を 0.10.35 から変えない**：1.0.0 以降には、使用統計を Google へ送る処理が入っている。変える時は `docs/DECISIONS.md` の D-002 に沿って調べ、ユーザーの承認を得る。
4. **秘密情報を直書きしない**：APIキー・トークン・パスワード等をソースコード、設定ファイル、ドキュメントに書かない。
5. **個人パスを書かない**：ユーザー名を含む絶対パスなど、特定の PC に固有のパスをリポジトリ内のファイルに書かない。
6. **`.agents/`・`.claude/` を作らない**：環境依存のフック設定やローカル専用ディレクトリはリポジトリに含めない（公開クリーン構成を維持する）。
7. **Non-Goals を無断実装しない**：`docs/DECISIONS.md` で実装しないと定めた機能は、承認なく追加しない。
8. **コンソールのエラーと警告を残さない**：表示を消すだけの対処をせず、原因を直す。詳細ログに回してよいのは、`handTracker.worker.ts` の `HARMLESS_NOTICES` に挙げた、動作に影響しない MediaPipe の通知だけとする。
9. **フレームレートの劣化とメモリリークを招かない**：描画ループの中で、3D のオブジェクトを毎回作らない（作業用の変数を使い回す）。変化のない DOM を毎フレーム書き換えない。不要になった Three.js の `Geometry` / `Material` / `Texture` は `dispose()` する。
10. **ドキュメントを同期する**：機能・UI・操作方法・設定項目などユーザー可視の変更を行った場合は、完了前に `docs/SPEC.md` と `README.md` / `README.ja.md` / `README.zh-CN.md` を同期更新する。

---

## 2. Coding & UI Conventions（実装規約）

### 命名規則
| 対象 | Do（推奨） | Don't（禁止） |
|---|---|---|
| ファイル名（`src/**/*.ts`） | `camelCase.ts`（例：`gestureRecognizer.ts`）。Worker は `*.worker.ts`、テストは `*.test.ts` | `GestureRecognizer.ts` や `gesture_recognizer.ts` の混在 |
| 型・クラス・インターフェース | `PascalCase`（例：`HandState`、`PanelRing`） | 接頭辞 `I`・`T`、アンダースコア区切り |
| 関数・変数・メソッド | `camelCase`（例：`measureHand`）。クラスの中では `public` / `private` を明示 | `snake_case` との混在 |
| 定数 | `UPPER_SNAKE_CASE`（例：`MAX_STEP_MS`）。時間は名前に `_MS` を付ける | マジックナンバーの直書き |
| HTML の id・CSS クラス | `kebab-case`（例：`debug-toggle`、`cursor-ring`）。状態は `is-*` クラスか `data-*` / `aria-*` 属性 | `camelCase` との混在 |
| ストレージキー | `'air_gesture_3d_ui:<snake_case>'` 形式を `src/config/storageKeys.ts` の `STORAGE_KEYS` に集約 | 各ファイルへのキー文字列の直書き |

### 状態管理の正本
| 状態 | 正本 | 決まり |
|---|---|---|
| 操作の種類、つまみ、両手ズーム、パーの進み具合 | `GestureRecognizer` | カメラもマウスも必ずここを通す。画面側で独自に判定しない |
| 手の追跡、カーソル位置、ピンチとパーのデバウンス | `HandTracks` | MediaPipe の結果を直接使うのは、骨格の表示だけ |
| 地球儀の向き、輪の回転、ズーム | `ViewMotion` | 描画（Three.js）に依存させない |
| パネルの置き方、選択、ドラッグ、拡大 | `PanelRing` | |
| 画面の状態 | `<body>` の `data-screen` / `data-input` / `data-expanded` | 書き換えるのは `src/main.ts` だけ |
| 保存する設定 | `localStorage` | `src/config/storageKeys.ts` の関数で読み書きする |

### しきい値と寸法
- ジェスチャーのしきい値は `gestureConfig.ts`、3D 空間の寸法と色は `sceneConfig.ts` に置き、使う側に数値を直書きしない。
- 時間はミリ秒で持ち、フレーム数では数えない（検出や描画の速さが変わっても、同じ感触にするため）。
- 距離は、手のひらの大きさ・画面幅・映像の高さに対する比率で持つ（カメラとの距離や画面の大きさに左右されないため）。
- 値を変えた時は、根拠（測定値など）をコメントに残し、`docs/SPEC.md` の判定条件も直す。

### UI のトーン
- **見た目**：暗い背景に、細く光る線。3D 空間が主役で、UI は暗い半透明の面に置き、飾りを増やさない。
- **色**：表示されている物は寒色（青の濃淡）、利用者の手が触れている物は暖色（`#ff9d5c`）にする。グラフの系列に暖色を使わない。
- **色の置き場所**：UI は `src/styles/base.css` の CSS 変数、3D とパネルは `sceneConfig.ts` の `COLORS` / `CHART`。同じ色が両方にあるため、変える時は同時に直す。
- **余白**：画面の端からの距離は `--gap`（24px、狭い画面では 12px）にそろえる。
- **文言**：短い日本語。問題を伝える時は、利用者が次にできることを添える（例：「ほかのアプリがカメラを使っていないか確認してください」）。
- **操作の邪魔をしない**：`#hud` は `pointer-events: none` を基本とし、触れる部品だけ `auto` にする。

### コメント
- 日本語で、コードから読み取れない理由・単位・根拠を書く。処理の言い換えは書かない。

### ファイル分割の閾値
- 1ファイル **300行目安**。超えそうな場合は、責務で分割してから追記する。
- `panelRing.ts` は 300 行に近い。パネルの置き方を増やす時は、先に配置の計算を別ファイルに分ける。
