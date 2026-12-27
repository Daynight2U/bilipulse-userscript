# ⚡ BiliPulse · B站全能增强助手

![BiliPulse 多账号面板与播放界面](./docs/promo/banner.png)

**一个零依赖油猴脚本，搞定电脑端 Bilibili 无感多账号秒切 · 16x 自由倍速 · Worker 后台免 FFmpeg 本地合并下载 · 全站圆角毛玻璃美化**

[![GreasyFork Version](https://img.shields.io/greasyfork/v/612439?style=for-the-badge&label=Greasy%20Fork&color=670000)](https://greasyfork.org/zh-CN/scripts/612439)
[![GreasyFork Installs](https://img.shields.io/greasyfork/dt/612439?style=for-the-badge&label=Installs&color=00aeec)](https://greasyfork.org/zh-CN/scripts/612439)
[![ScriptCat](https://img.shields.io/badge/🐱_ScriptCat_脚本站-国内高速安装-00aeec?style=for-the-badge)](https://scriptcat.org/zh-CN/script-show-page/9807)
[![GitHub Install](https://img.shields.io/badge/🚀_GitHub_直链-一键安装-fb7299?style=for-the-badge)](https://raw.githubusercontent.com/Daynight2U/bilipulse-userscript/main/bilipulse.user.js)
[![GitHub Stars](https://img.shields.io/github/stars/Daynight2U/bilipulse-userscript?style=for-the-badge&color=f59e0b)](https://github.com/Daynight2U/bilipulse-userscript/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/Daynight2U/bilipulse-userscript/ci.yml?style=for-the-badge&label=CI%20Verify)](https://github.com/Daynight2U/bilipulse-userscript/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge)](./LICENSE)

[English README](./README_EN.md) · [更新日志](./CHANGELOG.md) · [🚀 一键安装](#-30-秒极速安装) · [📊 同类对比](#-同类开源项目对比) · [✨ 核心功能](#-核心功能详解) · [⌨️ 快捷键](#️-快捷键与自定义) · [🛠️ 模块化开发](#️-模块化架构与构建) · [❓ 常见问题](#-常见问题-faq)

> 如果这个脚本帮你省下了来回切号、找解析站和调主题的时间，欢迎前往 **[GitHub 仓库 Daynight2U/bilipulse-userscript](https://github.com/Daynight2U/bilipulse-userscript)** 点一个 **⭐ Star**，让更多 B 站重度用户发现它！

---

## 功能图览

[![BiliPulse 多账号、倍速、下载、主题、听视频和破茧探索图览](./docs/promo/overview.jpg)](./docs/promo/README.md)

[查看高清横版与竖版宣传图](./docs/promo/README.md) · 界面使用演示数据

## 🔥 痛点终结：为什么选择 BiliPulse？

还在为了切大号/小号、开 3 倍速刷课、下载 B 站视频音频、美化界面而在浏览器装五六个互相打架的插件？**BiliPulse 把电脑端 B 站最刚需的能力浓缩进 1 个 100% 零外部 CDN 依赖的脚本中，Shadow DOM 彻底隔离，装完即爽：**

| 常见痛点 | 普通做法的烦恼 | ⚡ BiliPulse 的解法 |
| :--- | :--- | :--- |
| **多账号来回切换** | 官方退出登录会注销服务端 `SESSDATA` | 本地纯 JS 扫码添号不互踢、静默/保进度双模式、防误退保护；切换核验 UID，失败自动回滚原会话 |
| **刷课/长视频倍速** | 官方最高 `2.0x`，切 P/换画质就重置回 `1.0x` | **`0.1x ~ 16.0x` 自由倍速**融入原生菜单，支持 **UP 主独立倍速记忆**、**长按冲刺倍速**、`Z` 键瞬切原速 |
| **下载视频 & 纯音频** | 装客户端、找失效解析站、手动 `ffmpeg` 合并、直链 `403` | **内置 WBI 签名 + Web Worker 后台 fMP4 无损合并 + 8MB 分块 `Range` 断点续传 + 流式直写磁盘**，免 FFmpeg 直下 **4K MP4 / Hi-Res FLAC** |
| **圆角毛玻璃美化** | 手写主题易失效、全屏留黑边圆角、核显掉帧 | **5 套开箱即用主题 + 自定义本地壁纸**、**三档性能模式（极简/均衡/精致）**、夜间自动切极夜、按站点单独开关 |
| **信息流杂乱与依赖慢** | 国外 CDN 加载慢、CSS 污染原生页面 | **100% 零外部依赖**、`src/` 模块化开发 + 单文件构建分发，内置**首页/搜索关键词、UP 主与正则屏蔽** |

---

## 📊 同类开源项目对比

每个优秀项目侧重点不同，你可以按自己的使用习惯选择，也可以参考下表找到最适合你的方案：

| 维度 | ⚡ BiliPulse (本项目) | Bilibili-Evolved | BewlyBewly | Bilibili-Gate |
| :--- | :---: | :---: | :---: | :---: |
| **发布形态** | 单文件油猴脚本 | 油猴脚本 + 插件商店 | 浏览器扩展 | 油猴脚本 |
| **零外部 CDN 依赖** | ✅ 完全本地零依赖 | ⚠️ 需拉取组件库 | ✅ 本地打包 | ✅ 本地打包 |
| **多账号同时在线秒切** | ✅ 原生内置（扫码/静默/回滚） | ❌ | ❌ | ❌ |
| **免 FFmpeg 合并 + Worker/分块续传** | ✅ 纯 JS Worker + Range 续传 | ⚠️ 需外部下载器/工具 | ❌ | ❌ |
| **0.1x~16x 倍速 + UP 主记忆** | ✅ 内置 | ✅ 需装组件 | ❌ | ❌ |
| **圆角毛玻璃主题 + 性能分级** | ✅ 开箱即用（极简/均衡/精致） | ✅ 需装组件 | ✅ 强项（全站重构） | ⚠️ 聚焦首页 |
| **首页/搜索关键词 & UP 主屏蔽** | ✅ 普通词 / `up:作者` / `/正则/` | ✅ 需装组件 | ⚠️ 基础 | ✅ 强项（App 式推荐） |
| **听视频 + 睡眠定时 + 字幕搜索** | ✅ 内置 | ⚠️ 部分 | ❌ | ❌ |

---

## ✨ 核心功能详解

### 1. 👥 多账号同时在线 · 无感秒切（永不互踢）
- **📱 独立扫码添加新号**：匿名调用 B 站官方二维码接口，内置**纯 JS ISO/IEC 18004 二维码引擎本地绘制**，完全不经过任何第三方服务器，扫码添号绝不退出当前账号。
- **两种切换模式**：
  - **⚡ 静默切换（默认）**：不刷新页面，写入 Cookie 并核验新账号 UID，确认后同步页头头像并跨标签页广播。
  - **🔄 保进度重载**：核验成功后保存播放进度、倍速与画面模式，重载后自动续播。
- **事务级安全回滚**：写入失败或核验断网时自动恢复并复核切换前会话；临时网络故障不会误判账号过期。
- **🛡️ 防误点官方「退出登录」保护** + `Alt + 1~9` 秒切第 1~9 个账号 + 备注名管理 + 账号库 JSON 备份。

### 2. ⚡ 全能自定义倍速引擎（`0.1x ~ 16.0x`）
- 兼容普通视频、分 P、番剧、课程、稍后再看、SPA 无刷新切集，同时支持 `<video>` 与 WebAssembly `<bwp-video>`。
- **原生倍速菜单融合**：自定义档位直接注入右下角播放器菜单，支持自由增删。
- **四种记忆策略**：全局记住 / **按 UP 主独立记住** / 按单个视频记住 / 仅本次会话。
- **🚀 长按临时冲刺倍速**：按住 `` ` `` 键（可选 `→` 键）瞬间冲刺（默认 `3.5x`），松手恢复。

### 3. ⬇️ 大文件高清视频 & 纯音频无损下载（`Alt + D`）
- 覆盖普通投稿（含多 P）与番剧：`360P ~ 1080P60 / 4K / 8K / HDR`（AVC / HEVC / AV1）以及 `64K ~ 192K M4A / 杜比 / Hi-Res 无损 FLAC`。
- **v1.5/v1.6 新一代下载引擎**：
  - **🧵 Web Worker 后台线程封装**：Transferable 缓冲区零拷贝传递，CSP 受限环境下自动握手检测并无感回退主线程。
  - **📦 8 MB 分块 `Range` 断点续传**：大文件（≥24 MB）自动探测 `206 Partial Content`，单块网络失败自动重试 3 次，**绝不浪费已下载分块**。
  - **💾 流式直写磁盘（实验性）**：支持 `showSaveFilePicker` 浏览器可开启边合并边写盘，避免超大文件 Blob 内存峰值。
  - **下载前体积预估 + ≥300 MB 风险提醒 + 合并阶段随时取消 + 一键复制 FFmpeg 命令行**。

### 4. ✨ 全站圆角毛玻璃美化包（开箱即用）
- **5 套主题预设**：**🌌 极夜液态**（默认）、**☁️ 晴空微樱**、**🧊 冰川银雾**、**🍑 奶油暖光**、**🖼️ 自定义壁纸**（支持 URL 或本地上传）。
- **三档性能模式**：`极简`（无模糊零负担）/ `均衡`（轻模糊）/ `精致`（完整玻璃与微浮高光）。
- **贴心控制**：全局圆角/模糊度/透明度实时滑块、**🌙 夜间自动切极夜（22:00–07:00）**、**按当前子域单独禁用美化**（如消息中心/直播间），全屏自动零圆角。

### 5. 🎧 听视频 & 🔍 学习放映室工具
- **🎧 听视频**：点击播放栏倍速旁的「听视频」切到独立音轨，支持 **15 / 30 / 60 分钟睡眠定时**、**系统媒体键（MediaSession）**、**备用音轨自动切换**、**切换分 P 自动延续**。
- **🖼️ 画中画 (PiP)**：一键开关（`Alt + P` 或放映室面板按钮），自动同步当前自定义倍速。
- **🔍 字幕文本搜索与空降**：拉取 AI / 外挂字幕，输入关键词秒搜台词并点击精准跳转。
- **更多实用工具**：`Shift + S` 原画无水印截图、A-B 区间循环复读、300% WebAudio 音量增强、水平镜像/90° 旋转/护眼暖光滤镜、单视频时间书签、自动最高可用画质、播放器滚轮调节音量、纯净链接复制与封面提取。

### 6. 🧹 首页净化 · 关键词/UP 主屏蔽 · 破茧探索
- **🚫 首页与搜索屏蔽规则**：支持普通关键词、**`up:作者名`** 以及 **`/正则/i`** 语法，实时隐藏卡片且随时可撤销。
- **首页推荐净化**：默认隐藏首页左侧大轮播让原生推荐铺满整行，可选屏蔽首页推广广告、右侧活动横幅、下载客户端提示条、片尾遮挡推荐与催登弹窗。
- **🧭 破茧探索**：8 个领域 32 个话题每次随机抽取 4 个不同领域，支持自定义话题、👍/👎 偏好权重与近期去重（仅本地保存）。
- **⌨️ 快捷键自定义与冲突检测**：8 项核心操作可视化录键绑定，实时检测与保留键 `Alt+1~9` / 冲刺键的冲突。
- **💾 非敏感配置导入/导出**：一键导出/导入设置、倍速记忆、书签、屏蔽词与探索偏好（**绝不包含账号 Cookie**）。

---

## 🚀 30 秒极速安装

> **推荐环境**：多账号无感切换需要通过 `GM_cookie` 读写 `HttpOnly` 的 `SESSDATA`，请使用 **Tampermonkey（篡改猴）5.0+** 或 **ScriptCat（脚本猫）**。

### 方式一：脚本站 / 一键在线安装（推荐，自动同步更新）

- 🍴 **Greasy Fork（全球最大油猴脚本站，自动同步 GitHub）**：👉 **[前往 Greasy Fork 安装 BiliPulse](https://greasyfork.org/zh-CN/scripts/612439)**
- 🐱 **ScriptCat 脚本站（国内访问流畅，自动同步 GitHub）**：👉 **[前往 ScriptCat 安装 BiliPulse](https://scriptcat.org/zh-CN/script-show-page/9807)**
- 🚀 **GitHub Raw 直链安装**：👉 **[一键安装 `bilipulse.user.js`](https://raw.githubusercontent.com/Daynight2U/bilipulse-userscript/main/bilipulse.user.js)**

### 方式二：手动复制安装
1. 打开 **Tampermonkey** 图标 → **「添加新脚本」**。
2. 清空默认代码，复制 [`bilipulse.user.js`](./bilipulse.user.js) 全文粘贴保存（`Ctrl + S`）。
3. 打开 B 站，点击右下角可拖动的 **BiliPulse 悬浮胶囊**（或按 `Alt + B`）即可呼出控制面板。

---

## ⌨️ 快捷键与自定义

所有标记「可自定义」的快捷键均可在面板「更多 → 增强与净化 → 快捷键自定义与冲突检测」中点击重新录制：

| 默认快捷键 | 功能说明 | 可自定义 |
| :--- | :--- | :---: |
| `Alt + B` | 打开 / 关闭 BiliPulse 控制面板 | ✅ |
| `Alt + Q` | 直接打开「多账号切换」页 | ✅ |
| `Alt + D` | 直接打开「音视频下载」页 | ✅ |
| `Alt + P` | 进入 / 退出画中画 (PiP) | ✅ |
| `Z` | 在 `1.0x` 原速与自定义倍速间瞬切 | ✅ |
| `X` / `[` | 降低倍速（默认步进 `-0.25x`） | ✅ |
| `C` / `]` | 提高倍速（默认步进 `+0.25x`） | ✅ |
| `Shift + S` | 一键保存当前画面高清原图 PNG | ✅ |
| `Alt + 1` ~ `Alt + 9` | 一键秒切账号库第 1 ~ 9 个账号 | 保留 |
| 长按 `` ` `` | 临时冲刺倍速（可在倍速页改为 `→`） | 倍速页 |

---

## 🛠️ 模块化架构与构建

自 **v1.6.0** 起，项目采用 **模块化开发、零依赖单文件发布** 工程结构：

```text
bilipulse-userscript/
├── src/
│   ├── meta.js                # UserScript 元信息头
│   ├── core/                  # constants, qr, utils (含 HotkeyUtils), crypto (MD5/WBI), fmp4 (含 Worker), storage, bridge
│   ├── modules/               # theme, accounts, listen, player, downloader, subtitles, enhancer, discovery
│   ├── ui/                    # styles (Shadow DOM CSS), manager (控制面板 UI)
│   └── main.js                # 启动入口与跨标签页同步
├── scripts/build.mjs          # 零依赖构建脚本，同时输出根目录 bilipulse.user.js 与 dist/bilipulse.user.js
├── dist/bilipulse.user.js     # 发行产物副本
├── bilipulse.user.js          # 根目录构建产物（保持 Greasy Fork / ScriptCat 自动同步 URL 不变）
├── tests/                     # verify.mjs (含真实 FFmpeg/FFprobe 校验) + regression.mjs + player.mjs (Playwright)
├── docs/PROMOTION_PLAYBOOK.md # 社区发布与宣传文案模板
└── .github/workflows/         # ci.yml (单测 + 浏览器回归) & release.yml (tag 自动发版)
```

常用开发命令（Node.js 22+，零 npm 依赖）：

```bash
npm run build         # 从 src/ 构建 bilipulse.user.js 和 dist/bilipulse.user.js
npm run check:build   # 校验构建产物与 src/ 完全一致（CI 自动执行）
npm test              # 构建一致性 + 语法 + verify.mjs (含 FFmpeg) + regression.mjs
npm run test:browser  # 运行 Playwright Chromium 播放器浏览器回归测试
```

---

## ❓ 常见问题 FAQ

<details>
<summary><b>1. 为什么用 BiliPulse 切号不会把另一个账号踢下线？</b></summary>

B 站网页端点击官方「退出登录」时会请求注销接口，使当前 `SESSDATA` 在**服务端失效**。BiliPulse 使用匿名通道独立扫码获取新账号凭证，切换时仅在本地通过 `GM_cookie` 替换 Cookie，**从不调用服务端退出接口**，因此所有账号都能长期同时保持在线。
</details>

<details>
<summary><b>2. 下载视频会遇到 403 吗？能下 4K / Hi-Res 吗？</b></summary>

脚本通过 `GM_xmlhttpRequest` 自动附带合法的 `Referer` 与当前登录会话，并支持备用 CDN 自动回退与 8 MB 分块 `Range` 重试。只要当前账号有对应大会员权限（可先切到大会员号再点「重新解析」），即可拉取 1080P60 / 4K / 杜比 / Hi-Res FLAC。
</details>

<details>
<summary><b>3. 提示「不支持 GM_cookie」怎么办？</b></summary>

读写 B 站 `HttpOnly` 的 `SESSDATA` 需要浏览器扩展层 Cookie 权限，请使用 **Tampermonkey 5.0+** 或 **ScriptCat（脚本猫）**。即使没有 `GM_cookie`，倍速、下载、美化、画中画与屏蔽等功能也均可正常使用。
</details>

<details>
<summary><b>4. 账号 Cookie、壁纸和配置安全吗？会不会上传服务器？</b></summary>

**绝对不会。** 所有凭证、壁纸、屏蔽词与配置 100% 存储在您本地浏览器的扩展存储中，二维码绘制与 MP4 音画合并全部在本地完成，脚本仅与官方 `*.bilibili.com` 及官方视频 CDN 通信。导出配置 JSON 时也绝不包含任何 Cookie。
</details>

---

## 🤝 参与贡献 & 支持项目

- 提交 [Bug 反馈](https://github.com/Daynight2U/bilipulse-userscript/issues/new?template=bug_report.yml) 或 [功能建议](https://github.com/Daynight2U/bilipulse-userscript/issues/new?template=feature_request.yml)
- 欢迎 Fork & Pull Request，一起把电脑端 B 站体验做到极致！
- 觉得好用请点个 **⭐ Star** 支持一下！

[![Star History Chart](https://api.star-history.com/svg?repos=Daynight2U/bilipulse-userscript&type=Date)](https://star-history.com/#Daynight2U/bilipulse-userscript&Date)

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源，仅供个人学习与效率提升使用，请遵守 Bilibili 平台服务条款与视频作者版权规范。
