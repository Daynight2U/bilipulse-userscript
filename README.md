# ⚡ BiliPulse · B站全能增强助手

**一个零依赖油猴脚本，搞定电脑端 Bilibili 无感多账号秒切 · 16x 自由倍速 · 音视频免 FFmpeg 本地合并下载 · 全站圆角毛玻璃美化**

[![GreasyFork](https://img.shields.io/badge/🍴_Greasy_Fork-一键安装-670000?style=for-the-badge)](https://greasyfork.org/zh-CN/scripts/612439)
[![ScriptCat](https://img.shields.io/badge/🐱_ScriptCat_脚本站-国内高速安装-00aeec?style=for-the-badge)](https://scriptcat.org/zh-CN/script-show-page/9807)
[![GitHub Install](https://img.shields.io/badge/🚀_GitHub_直链-一键安装-fb7299?style=for-the-badge)](https://raw.githubusercontent.com/Daynight2U/bilipulse-userscript/main/bilipulse.user.js)
[![GitHub Stars](https://img.shields.io/github/stars/Daynight2U/bilipulse-userscript?style=for-the-badge&color=f59e0b)](https://github.com/Daynight2U/bilipulse-userscript/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/Daynight2U/bilipulse-userscript/ci.yml?style=for-the-badge&label=CI%20Verify)](https://github.com/Daynight2U/bilipulse-userscript/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge)](./LICENSE)

[🚀 一键安装](#-30-秒极速安装) · [🔥 为什么选它](#-痛点终结为什么选择-bilipulse) · [✨ 核心功能](#-核心功能详解) · [⌨️ 快捷键](#️-快捷键速查) · [🔬 硬核技术](#-零依赖硬核实现) · [❓ 常见问题](#-常见问题-faq)

> 如果这个脚本帮到了你，欢迎前往 **[GitHub 仓库 Daynight2U/bilipulse-userscript](https://github.com/Daynight2U/bilipulse-userscript)** 点一个 **⭐ Star** 支持一下，让更多 B 站重度用户发现它！

---

## 听视频

点击播放栏倍速旁的「听视频」，暂停原视频并切换到独立音轨。支持 **15 / 30 / 60 分钟睡眠定时**、**系统媒体控制键（MediaSession）** 以及 **切换分 P / 下一集自动延续听视频模式**。使用画面中央的音频控件暂停或拖动进度，点击「看视频」从当前位置切回。音频地址加载失败或超时会依次尝试备用地址，全部失败时返回原播放器。

## 首页推荐

默认隐藏首页左侧大轮播，让原生推荐视频铺满整行。可在「更多 → 增强与净化 → 隐藏首页大轮播」关闭。

## 🧭 破茧探索

在「更多 → 破茧探索」或脚本菜单中打开。从 8 个领域的 32 个话题中每次随机抽取 4 个不同领域，连续两批及近期推荐自动去重。支持 **自定义兴趣题库** 与 **👍/👎 领域反馈**，点击话题会打开 B 站搜索，结果由 B 站排序。

面板使用天数、最近使用日期、打开次数和探索点击次数仅保存在本机，可在探索页清零。第 3 个使用日起打开面板时会邀请你为项目点 Star，仅提示一次，清零统计不会重置提醒。


## 🔥 痛点终结：为什么选择 BiliPulse？

还在为了切大号/小号、开 3 倍速刷课、下载 B 站视频音频、美化界面而在浏览器装五六个互相打架的插件？**BiliPulse 把电脑端 B 站最刚需的能力浓缩进 1 个零外部 CDN 依赖的脚本中，Shadow DOM 彻底隔离，装完即爽：**

| 常见痛点 | 普通做法的烦恼 | ⚡ BiliPulse 的解法 |
| :--- | :--- | :--- |
| **多账号来回切换** | 官方退出登录会注销服务端 `SESSDATA` | 支持扫码添号、静默切换、保进度重载和防误退出。切换时核对新账号 UID，失败时尝试恢复原会话。 |
| **刷课/长视频倍速** | 官方最高只给 `2.0x`，切 P/换画质就重置回 `1.0x` | **`0.1x ~ 16.0x` 自由倍速**直接注入 B 站原生倍速菜单，兼容 `<video>` / `<bwp-video>`，支持**长按冲刺倍速** + `Z` 键一键回原速 + 全局/单视频记忆！ |
| **下载视频 & 纯音频** | 装客户端、找失效解析站、手动 `ffmpeg` 合并音画、直链 `403` | **内置 WBI 签名解析 + 纯 JS 本地 fMP4 音画无损合并引擎**，无需 FFmpeg、无需服务器，直接下 **1080P60/4K 完整 MP4** 或 **Hi-Res FLAC / 192K M4A 纯音频**！ |
| **圆角毛玻璃美化** | 手写 Stylus 主题易失效、全屏留黑边圆角、滚屏掉帧 | **开箱即用的 5 套圆角毛玻璃美化包 + 自定义本地壁纸**，实时滑块调圆角/模糊/透明度，全屏自动归零圆角，GPU 固定背景层丝滑不卡顿！ |
| **脚本臃肿冲突** | 依赖国外 CDN 加载慢、CSS 污染 B 站原生排版 | **100% 零外部依赖单文件**，UI 全在 Shadow DOM 内隔离，国内网络毫秒加载，全屏模式下同样可用！ |

---

## ✨ 核心功能详解

### 1. 👥 多账号同时在线 · 无感秒切（永不互踢）
- **📱 独立扫码添加新号**：匿名调用 B 站官方二维码接口，并使用**内置纯 JS 二维码引擎本地绘制**（绝不经过任何第三方二维码接口），手机扫码即可把任意多个账号存入账号库——**完全不退出、不打断当前正在看视频的账号**。
- **两种无感切换模式一键切换**：
  - **⚡ 静默切换（默认）** 保持页面打开，脚本写入登录 Cookie 并核对当前 UID，确认后更新面板和页头头像，通知其他标签页。
  - **🔄 保进度重载** 在核验成功后保存播放进度、倍速和画面模式，再刷新页面以同步画质和互动状态。
- **切换失败时** 脚本会尝试恢复并复核切换前的登录凭证。若提示无法确认恢复结果，请先刷新核对当前账号，再评论或投币。临时网络故障不会被直接判定为账号过期。
- **🛡️ 防误点官方「退出登录」保护**：拦截 B 站原生退出按钮并提醒，彻底杜绝手滑导致服务端注销已保存账号。
- **全能管理**：`Alt + 1~9` 键盘秒切 · 跨标签页实时同步 · 一键全库登录态检测 · 自定义备注名（如「大会员大号」「学习号」）· 账号库 JSON 备份导入导出。

### 2. ⚡ 全能自定义倍速引擎（`0.1x ~ 16.0x`）
- 全面支持普通视频、分 P、番剧、课程、稍后再看、SPA 无刷新切视频，兼容 `<video>` 与 WebAssembly `<bwp-video>`。
- **原生倍速菜单深度融合**：自定义倍速档位直接显示在 B 站播放器右下角倍速列表中，支持自由增删排序。
- **四种倍速记忆策略**：全局记住 / **按 UP 主独立记住** / 按单个视频独立记住 / 仅本次会话记忆，切集切画质不回弹。
- **🚀 长按临时冲刺倍速**：按住 `` ` `` 键（或改为长按 `→` 键）瞬间进入自定义冲刺倍速（默认 `3.5x`），松手丝滑恢复原速。
- **顺手快捷键**：`Z` 键在 `1.0x` 原速与上次倍速间一键来回切换；`X` / `C`（或 `[` / `]`）精细加减速；居中毛玻璃 OSD 胶囊提示（真正全屏模式也可见）。

### 3. ⬇️ 高清视频 & 纯音频无损下载（`Alt + D`）
- **全画质 / 全音质自动解析**：支持普通投稿（含多 P）与番剧，覆盖 `360P ~ 1080P / 1080P60 / 4K / 8K / HDR`（AVC H.264 / HEVC / AV1）及 `64K / 132K / 192K M4A / 杜比 / Hi-Res 无损 FLAC`。
- **🎬 一键下载音画合一 MP4（免 FFmpeg · 低内存零拷贝）**：内置纯 JS **ISO-BMFF (fMP4) 无损封装器**（`subarray` 零拷贝分片 + 分片 `Blob` 直构 + 异步分批让出主线程），支持**下载前体积预估与大文件（≥300 MB）风险提醒**、**自动重试 + 备用 CDN 回退**、**合并阶段随时取消**，无需 FFmpeg、无需服务器。
- **灵活提取**：支持 **🎵 仅下载纯音频 (`.m4a` / `.flac`)**、**🎞️ 仅下载无声纯视频轨**、**⚡ 官方直连 MP4**，以及针对超大 4K/8K 视频的 **📋 一键复制 FFmpeg 命令行**。
- 直连 MP4 仅在接口返回单个文件时显示。若返回多个连续片段，可使用同一分集的可用 DASH 音视频轨进行合并。

### 4. ✨ 全站圆角毛玻璃美化包（开箱即用）
- **5 套精选氛围预设一键切换**：
  - **☁️ 晴空微樱**：樱粉花雾、薰衣草紫与晴空蓝
  - **🌌 极夜液态**（默认）：深邃护眼极夜暗色玻璃，自动重映射 B 站全站 CSS 变量（首页 / 播放页 / 新版 Shadow DOM 评论区全适配）
  - **🧊 冰川银雾**：冰湖青蓝渐变与银白玻璃
  - **🍑 奶油暖光**：杏桃橙霞、蜂蜜金与奶油白
  - **🖼️ 自定义壁纸**：支持粘贴图片 URL 或**直接上传本地图片**（自动压缩存储），支持调整壁纸暗度与亮/暗玻璃卡片风格
- **所见即所得实时精调**：全局圆角（`8px ~ 24px`）、毛玻璃模糊度（`4px ~ 32px`）、卡片不透明度（`35% ~ 92%`）、悬停微浮高光动效、播放器玻璃柔光外框；支持 **性能档位（极简 / 均衡 / 精致）**、**🌙 夜间自动切极夜（22:00–07:00）** 与 **按当前站点单独禁用美化**；进入全屏/网页全屏自动恢复零圆角。

### 5. 🎬 放映室增强 & 页面净化（全可单独开关）
- **📸 高清原画截图**：兼容 `<video>` 与 `<bwp-video>`，支持原分辨率无水印 PNG 下载或直接复制到剪贴板（`Shift + S`）。
- **🔁 A-B 区间循环复读机**：外语精听、乐器扒谱、名场面循环神器。
- **🔊 300% 音量增强器**：按需挂载 Web Audio `GainNode`，拯救录音声音极小的视频。
- **🎨 画面变换与护眼滤镜**：水平镜像翻转（学舞/教学必备）、90° 旋转、亮度/对比度/饱和度/护眼暖光调节。
- **📌 单视频时间点书签** & **🔍 字幕文本搜索与空降**：支持拉取 AI / 外挂字幕，输入关键词秒搜台词并点击精准跳转。
- **📺 自动最高可用画质**、**🔊 播放器悬停滚轮调节音量** & **💾 配置 JSON 导入/导出（不含账号 Cookie，安全迁移）**。
- **🔗 快捷工具 & 纯净模式**：一键复制无追踪参数纯净链接（可选带时间戳）、提取高清封面大图、自动宽屏/网页全屏、屏蔽首页推广广告/右侧活动横幅/下载客户端提示条/片尾推荐浮层/催登弹窗。

---

## 🚀 30 秒极速安装

> **推荐环境**：多账号无感切换需要通过 `GM_cookie` 读写 B 站 `HttpOnly` 的 `SESSDATA`，请使用 **Tampermonkey（篡改猴）5.0+** 或 **ScriptCat（脚本猫）**。

### 方式一：脚本站 / 一键在线安装（推荐，自动同步更新）
已安装油猴扩展的浏览器，直接任选下方入口点击「安装」即可：

- 🍴 **Greasy Fork（全球最大油猴脚本站，已自动同步 GitHub）**：👉 **[前往 Greasy Fork 安装 BiliPulse](https://greasyfork.org/zh-CN/scripts/612439)**
- 🐱 **ScriptCat 脚本站（国内访问流畅，已自动同步 GitHub）**：👉 **[前往 ScriptCat 安装 BiliPulse](https://scriptcat.org/zh-CN/script-show-page/9807)**
- 🚀 **GitHub Raw 直链安装**：👉 **[一键安装 `bilipulse.user.js`](https://raw.githubusercontent.com/Daynight2U/bilipulse-userscript/main/bilipulse.user.js)**

### 方式二：手动复制安装
1. 点击浏览器工具栏的 **Tampermonkey** 图标 → **「添加新脚本」**。
2. 清空编辑器默认代码，复制 [`bilipulse.user.js`](./bilipulse.user.js) 全文粘贴进去并按 `Ctrl + S` 保存。
3. 打开 [https://www.bilibili.com/](https://www.bilibili.com/)，点击右下角可拖动的 **BiliPulse 悬浮胶囊**（或按 `Alt + B`）即可呼出控制面板。
4. 首次下载音视频或请求 B 站接口时，若油猴弹出域名跨域授权提示，选择 **「总是允许」** 即可。

---

## ⌨️ 快捷键速查

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Alt + B` | 打开 / 关闭 BiliPulse 控制面板 |
| `Alt + Q` | 直接打开「多账号切换」页 |
| `Alt + D` | 直接打开「音视频下载」页 |
| `Alt + 1` ~ `Alt + 9` | 一键无感秒切账号库第 1 ~ 9 个账号 |
| `Z` | 在 `1.0x` 原速与上次自定义倍速间瞬切 |
| `X` / `[` | 降低倍速（默认步进 `-0.25x`） |
| `C` / `]` | 提高倍速（默认步进 `+0.25x`） |
| 长按 `` ` ``（Esc 下方） | 临时冲刺倍速（默认 `3.5x`，松手恢复原速） |
| `Shift + S` | 一键保存当前视频画面高清原图 PNG |

---

## 🔬 零依赖硬核实现

面向开发者与技术爱好者，本脚本单文件内完全自研且经过自动化单元测试验证的核心组件包括：

- **纯 JS ISO/IEC 18004 二维码编码器**：完整实现 GF(256) Reed-Solomon 纠错码、掩码评分优选、BCH(15,5) 格式信息与 BCH(18,6) 版本信息（覆盖 Version 1 ~ 10），通过独立解码器 + RS 全伴随式归零验证。
- **纯 JS RFC-1321 MD5 & B 站 WBI 签名器**：与 Node `crypto` 逐字节校验一致，实时签发高清流拉取请求。
- **纯 JS ISO-BMFF (fMP4) 音画无损封装器**：解析并重组 `ftyp` / `moov`（合并 `mvhd`、`trak`、`mvex`/`trex`）并按 `tfdt` 解码时间戳交织 `moof` + `mdat` 分片；GitHub Actions CI 每次提交都会用真实 `ffmpeg` 生成 H.264/AAC `.m4s` 流经本封装器合并后用 `ffprobe` & `ffmpeg` 全帧解码校验零报错。
- **全屏 Top-Layer 自适应 Shadow DOM**：监听 `fullscreenchange` 自动重挂载宿主节点，保证真正全屏看视频时控制面板与倍速 OSD 依然丝滑呈现。

在项目根目录运行语法、核心模块、账号及下载回归测试。建议使用 Node.js 22，安装 FFmpeg 和 FFprobe 后可以进行真实音视频验证。

```bash
npm test
```

GitHub Actions 在单元测试后运行播放器浏览器测试，捕获页面未处理异常。测试使用独立的 Chromium 和模拟页面，不读取真实账号。开发环境已安装 Playwright 和 Chromium 时，运行 `npm run test:browser`。也可通过环境变量 `BP_PLAYWRIGHT` 指定 Playwright 模块目录，`BP_CHROMIUM` 指定浏览器可执行文件。脚本本身无需安装这些工具。

---

## ❓ 常见问题 FAQ

<details>
<summary><b>1. 为什么用 BiliPulse 切号不会把另一个账号踢下线？</b></summary>

B 站网页端点击官方「退出登录」时会请求注销接口，使当前 `SESSDATA` 在**服务端失效**。BiliPulse 使用匿名通道独立扫码获取新账号凭证，切换时仅在本地通过 `GM_cookie` 替换 Cookie，**从不调用服务端退出接口**，因此所有账号都能长期同时保持在线。
</details>

<details>
<summary><b>2. 为什么我点击下载视频不会遇到 403？能下 4K / Hi-Res 吗？</b></summary>

脚本通过 `GM_xmlhttpRequest` 自动附带合法的 `Referer` 与当前登录会话，并内置备用 CDN 自动故障转移。只要当前切换到的账号拥有大会员权限（可先在「多号」切到大会员号再点「重新解析」），即可直接拉取 1080P60 / 4K / 杜比 / Hi-Res FLAC 无损音轨。
</details>

<details>
<summary><b>3. 提示「不支持 GM_cookie」怎么办？</b></summary>

读写 B 站 `HttpOnly` 的 `SESSDATA` 需要浏览器扩展层 Cookie 权限。请将油猴更新至 **Tampermonkey 5.0+** 或改用 **ScriptCat（脚本猫）**。即使没有 `GM_cookie`，自定义倍速、音视频下载、圆角毛玻璃美化与放映室工具也均可正常使用。
</details>

<details>
<summary><b>4. 账号 Cookie 和壁纸安全吗？会不会上传服务器？</b></summary>

**绝对不会。** 所有账号凭证、自定义壁纸与配置 100% 存储在您本地浏览器的油猴扩展存储空间中，二维码绘制与 MP4 音画合并全部在本地完成，脚本仅与官方 `*.bilibili.com` 及 B 站官方视频 CDN 通信。
</details>

---

## 🤝 参与贡献 & 支持项目

- 欢迎提交 [Issue](https://github.com/Daynight2U/bilipulse-userscript/issues) 反馈 Bug 或许愿新功能！
- 欢迎 Fork & Pull Request 一起把电脑端 B 站体验做到极致！
- 如果喜欢 **BiliPulse**，别忘了点个 **⭐ Star** 支持一下！

[![Star History Chart](https://api.star-history.com/svg?repos=Daynight2U/bilipulse-userscript&type=Date)](https://star-history.com/#Daynight2U/bilipulse-userscript&Date)

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源，仅供个人学习与效率提升使用，请遵守 Bilibili 平台服务条款与视频作者版权规范。
