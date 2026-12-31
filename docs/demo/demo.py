"""README のデモ GIF を録画する時の操作手順（AI エージェントの録画スキルが読む）"""

SERVE = "dist"
SIZE = (720, 450)
COLOR_SCHEME = "dark"
END_HOLD = 0.6
MAX_MB = 5
BROWSER = {"channel": "chromium", "args": ["--enable-unsafe-webgpu"]}
ALT = {
    "README.md": "Demo in mouse mode: spin the holographic globe, open an information panel and zoom",
    "README.ja.md": "マウスモードの操作デモ（地球儀を回し、情報パネルを拡大してズームする）",
    "README.zh-CN.md": "鼠标模式操作演示（旋转全息地球仪、放大信息面板并缩放）",
}


def prepare(demo):
    demo.page.wait_for_selector('[data-start="mouse"]')
    demo.page.click('[data-start="mouse"]')
    demo.wait(1.5)


def run(demo):
    demo.move((225, 248), seconds=0.4)
    demo.move((495, 218), seconds=0.45)
    demo.wait(0.5)
    demo.move((645, 270), seconds=0.9)
    demo.click((645, 270), after=1.3)
    demo.click((645, 105), after=0.4)
    demo.scroll(-300, seconds=0.6, after=0.4)
    demo.page.keyboard.down("Space")
    demo.wait(1.3)
    demo.page.keyboard.up("Space")
    demo.wait(0.4)
