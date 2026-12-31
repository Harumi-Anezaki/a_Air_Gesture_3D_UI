[English](README.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

# Air Gesture 3D UI

A web app for controlling a hologram-style 3D globe and its information panels with nothing but hand movements in front of a webcam. The camera video is processed entirely inside your browser and is never saved or sent anywhere.

<!-- readme-demo:demo:start -->

![Demo in mouse mode: spin the holographic globe, open an information panel and zoom](docs/images/demo.gif)

<!-- readme-demo:demo:end -->

## Features

- **Air gestures**: Move your hand, pinch, spread both hands apart, or hold an open palm. No other input is needed.
- **3D hologram space**: Six information panels (signal waveform, system status, network and more) orbit a glowing wireframe globe. You can enlarge a panel or move it wherever you like.
- **Steady control**: Smoothing reduces hand tremor, and brief misdetections are ignored.
- **Debug view**: The bottom-right corner shows the camera video, the hand skeleton, the name of the current gesture and the FPS. You can turn it on or off at any time.
- **Mouse mode**: Try the same controls with a mouse when no camera is available.
- **No external traffic**: The hand-tracking model is bundled with the app, and the browser itself (via CSP) blocks connections to any other server.

## Requirements

- **Browser**: The latest version of Chrome or Edge (tested on Windows 11)
- **Node.js**: 22.12 or later (used to start and build the app)
- **Webcam**: Built-in or external. Not needed in mouse mode.

## Getting Started

1. Install the packages.

   ```bash
   npm install
   ```

2. Start the app and open the URL it prints (usually `http://localhost:5173/`) in your browser.

   ```bash
   npm run dev
   ```

3. Click 「カメラで始める」 (Start with camera) and allow access to the camera. To go without a camera, click 「マウスで試す」 (Try with mouse).

If Windows PowerShell blocks `npm`, use `npm.cmd` instead.

### Production build

```bash
npm run build
npm run preview
```

`npm run build` writes the files to publish to `dist/`, and `npm run preview` lets you check them locally first. You can put the contents of `dist/` on any static host as they are, including in a subfolder.

### Controls

| Action | Camera | Mouse |
|---|---|---|
| Move the cursor | Move your hand | Move the mouse |
| Spin the globe | Move your hand quickly (or pinch an empty area and move) | Move the mouse quickly (or left-drag an empty area) |
| Enlarge a panel, or restore it | Pinch the panel and release right away | Click the panel |
| Move a panel | Pinch the panel and move | Left-drag the panel |
| Zoom the whole space | Pinch with both hands, then move them apart or together | Turn the wheel |
| Return to the full view | Open your hand and hold it still for 1 second | Hold the Space key for 1 second |
| Show or hide the debug view | D key, or 「デバッグ表示」 (Debug view) at the bottom right | Same |

Tips for camera control:

- Work in a well-lit place and keep your whole palm in the picture. About 40–70 cm from the camera is a good distance.
- To pinch, bring the tips of your thumb and index finger together and keep the other fingers loosely extended. A closed fist does not count as a pinch.
- The cursor ring shrinks as your fingers get closer, and fills in when you pinch.

### Checklist

After starting the app with `npm run dev`, go through these items in order. If you keep the browser's developer tools (F12) open, you can check the last items along the way.

**1. Mouse mode** (「マウスで試す」 on the start screen)

- [ ] **Move the mouse slowly** → Only the cursor moves
- [ ] **Move the mouse quickly** → The globe spins, and slows down gradually after you stop
- [ ] **Click a panel** → It comes to the front and grows; clicking again restores it
- [ ] **Left-drag a panel** → It follows the cursor and stays where you release it
- [ ] **Left-drag an empty area** → The globe turns in the direction you drag
- [ ] **Turn the wheel** → The whole space zooms in and out
- [ ] **Hold the Space key for 1 second** → The ring around the cursor fills up, then the panels and the view return to their original state

**2. Camera mode** (「カメラ」 at the top right)

- [ ] **Allow access to the camera** → The video appears at the bottom right, with the skeleton drawn over your hand
- [ ] **Move one hand slowly, then stop** → The cursor follows your hand and does not shake while you hold still
- [ ] **Move one hand quickly** → The globe spins
- [ ] **Point at a panel, pinch and release right away** → The panel grows; doing it again restores it
- [ ] **Pinch a panel and move** → The panel follows your hand and stays where you release it
- [ ] **Pinch with both hands and move them apart or together** → The whole space zooms, and the zoom level appears between your hands
- [ ] **Open your hand and hold it still for 1 second** → The ring around the cursor fills up, then the panels and the view return to their original state
- [ ] **Make a fist, or hold a relaxed hand still** → Nothing is selected and nothing is reset
- [ ] **Move your hand out of the picture** → The cursor disappears and 「手が見えません」 (No hand in view) appears at the bottom right

**3. Debug view and switching modes**

- [ ] **Watch the bottom right while you use the controls above** → The gesture name changes between 「移動」 (Move), 「ピンチ（選択）」 (Pinch: select), 「ピンチしてドラッグ」 (Pinch and drag), 「両手ピンチ（ズーム）」 (Two-hand pinch: zoom) and 「パー（リセット待ち）」 (Open palm: waiting to reset)
- [ ] **Press the D key** → The debug view closes, and opens again when you press the key once more
- [ ] **Click 「マウス」 (Mouse) at the top right** → The app switches to mouse mode and the camera light goes off

**4. Errors and network traffic**

- [ ] **Block the camera in the address bar settings, reload the page and click 「カメラで始める」** → The reason and what to do about it appear, and you can carry on with 「マウスで試す」
- [ ] **Look at "Console" in the developer tools** → No errors or warnings have appeared during any of the steps so far (not even when you block the camera)
- [ ] **Look at "Network" in the developer tools** → `localhost` is the only server contacted (`blob:` and `data:` entries are data inside the browser)

## Configuration

The app uses no environment variables or API keys. When you choose a camera or turn the debug view on or off, the choice is saved in that browser.

You can adjust how the controls feel in [src/config/gestureConfig.ts](src/config/gestureConfig.ts). While `npm run dev` is running, the page reloads automatically when you save the file. The debug view at the bottom right shows your current pinch ratio (「ピンチ比」).

| Problem | Setting | Current value | How to change it |
|---|---|---|---|
| Pinching does nothing | `pinch.enterRatio` | 0.22 | Increase it (up to 0.30) |
| It reacts when you are not pinching | `pinch.enterRatio` | 0.22 | Decrease it |
| Dragging is interrupted | `pinch.exitRatio` | 0.34 | Increase it (up to 0.38) |
| A quick release moves the panel instead of enlarging it | `tap.maxTravel.camera` | 0.05 | Increase it |
| The globe spins with the slightest movement | `spin.startSpeed` and `spin.fullSpeed` | 0.17 and 0.33 | Increase both |
| The cursor shakes | `pointer.minCutoff` | 1.2 | Decrease it (this adds delay) |
| The cursor lags behind | `pointer.easeMs` | 45 | Decrease it (this adds small jitter) |
| Holding an open palm does not reset the view | `palm.enterReach` | 1.15 | Decrease it (down to 1.10) |
| The view resets when you do not want it to | `palm.holdMs` | 1000 | Increase it |

## Notes and Limitations

- **The numbers on the panels are not real**: They are generated to show movement and do not describe your computer or network.
- **Where the camera works**: Browsers allow camera access only on `https://` or `http://localhost`. If you open the app over `http://` from another device on the same network, only mouse mode works.
- **Opening the file directly**: The app does not run if you double-click `index.html`.
- **Response speed**: Hand tracking runs on the CPU. While other heavy tasks are running, the app may respond late or miss a quick pinch. If that happens, hold the pinch for about half a second before you release it.
- **MediaPipe version**: Versions 1.0.0 and later contain code that sends usage statistics to Google. To keep the app from sending anything, it is pinned to 0.10.35, which has no such code. Please do not upgrade it.
- **Language**: The on-screen text is in Japanese only.
- **Not tested**: Firefox, Safari and smartphones have not been tested.

## Libraries and Assets

| Name | Purpose | License |
|---|---|---|
| [Three.js](https://threejs.org/) 0.188.0 | 3D rendering | MIT |
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.35 | Hand tracking | Apache-2.0 |
| MediaPipe Hand Landmarker model ([public/models/](public/models/)) | Hand-tracking model | Apache-2.0 |
| [Natural Earth](https://www.naturalearthdata.com/) | Coastlines and land on the globe | Public domain |

Developer documents (in Japanese): [Rules and structure](AGENTS.md), [Specification](docs/SPEC.md), [Design decisions](docs/DECISIONS.md), [Verification steps](docs/VERIFY.md)
