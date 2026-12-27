# BiliPulse 宣传素材 · v1.6.2

![横版总览](overview.jpg)

| 主题 | 1920 × 1080 | 1242 × 1660 |
|---|---|---|
| 产品封面 | [横版](wide/01-cover.png) | [竖版](vertical/01-cover.png) |
| 多账号切换 | [横版](wide/02-accounts.png) | [竖版](vertical/02-accounts.png) |
| 自由倍速 | [横版](wide/03-speed.png) | [竖版](vertical/03-speed.png) |
| 音视频下载 | [横版](wide/04-download.png) | [竖版](vertical/04-download.png) |
| 玻璃主题 | [横版](wide/05-beauty.png) | [竖版](vertical/05-beauty.png) |
| 听视频 | [横版](wide/06-listen.png) | [竖版](vertical/06-listen.png) |
| 破茧探索 | [横版](wide/07-discover.png) | [竖版](vertical/07-discover.png) |
| 项目入口 | [横版](wide/08-open.png) | [竖版](vertical/08-open.png) |

[README 横幅](banner.png) · [GitHub 社交预览](social.png) · [矢量标志](logo.svg) · [透明背景标志](logo.png)

第 8 张的二维码指向 [GitHub 仓库](https://github.com/Daynight2U/bilipulse-userscript)。账号、倍速、下载、美化和探索面板来自脚本的本地渲染，使用虚构账号和视频数据。山景、播放器和听视频控件为宣传示意图。

## 修改文案

解压后用 Edge 打开 [index.html](index.html)，通过底部工具栏切换图片、横竖版和编辑文案。「保存文案」会在浏览器本地保存并下载 copy.json。将该文件放到 index.html 同级，导出程序就会读取它。也可直接修改 index.html 的 rows 数组、version 变量和 CSS。保留 ui 目录与 logo.svg。

## 批量导出

在本目录使用 Node.js 运行以下命令。Playwright 仅用于制作宣传图。为匹配原图字形，建议使用装有微软雅黑的 Windows。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node export.cjs
```

单独运行 `node export.cjs vertical` 可只导出竖版。其他参数为 wide、banner、social。已安装 Playwright 和浏览器时，也可以用 BP_PLAYWRIGHT 和 BP_CHROMIUM 指定模块目录和浏览器可执行文件。

仓库中更新脚本后，可在 docs/promo 运行 `node capture.cjs` 重新生成面板截图和二维码，再运行导出程序。截图程序依赖仓库根目录的 bilipulse.user.js，独立素材包使用随附的截图即可。
