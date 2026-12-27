# BiliPulse 宣传素材 · Edge 实拍版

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

第 8 张的二维码指向 [GitHub 仓库](https://github.com/Daynight2U/bilipulse-userscript)。面板取自 Edge 中运行的 BiliPulse，使用局部截图展示切号、倍速、下载选项、外观、听视频和破茧探索。美化对比采用同一页面的分区导航。图片没有收录视频画面、标题、封面、评论或用户账号列表。

## 修改文案

解压后用 Edge 打开 [index.html](index.html)，通过底部工具栏切换图片、横竖版和编辑文案。「保存文案」会在浏览器本地保存并下载 copy.json。将该文件放到 index.html 同级，导出程序就会读取它。也可直接修改 index.html 的 rows 数组和 CSS。保留 ui 目录与 logo.svg。

## 批量导出

在本目录使用 Node.js 运行以下命令。Playwright 仅用于制作宣传图。为匹配原图字形，建议使用装有微软雅黑的 Windows。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node export.cjs
```

单独运行 `node export.cjs vertical` 可只导出竖版。其他参数为 wide、banner、social。已安装 Playwright 和浏览器时，也可以用 BP_PLAYWRIGHT 和 BP_CHROMIUM 指定模块目录和浏览器可执行文件。

如需更新界面图片，请直接在 Edge 截取对应控件，按 ui 目录的文件名和宽高比替换。避免截入账号列表、第三方视频内容和通知。重新导出后检查横竖两种构图。
