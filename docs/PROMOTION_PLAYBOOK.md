# BiliPulse 开源宣传与引流实战手册

> 总结自高 Star 同类开源脚本（`Bilibili-Evolved`、`BewlyBewly`、`Bilibili-Gate`、`BilibiliSponsorBlock`）的冷启动与留存做法。

## 1. GitHub 仓库门面优化清单（手动在 GitHub 网页操作）
- **Repository Topics**（添加以下标签提升搜索曝光）：
  `bilibili`, `userscript`, `tampermonkey`, `scriptcat`, `multi-account`, `playback-speed`, `video-downloader`, `fmp4`, `glassmorphism`, `zero-dependency`, `b站`, `油猴脚本`
- **Social Preview 图**：上传一张 `1280×640` 的深色极夜毛玻璃效果拼接图（多号面板 + 原生倍速 + 下载进度 + 播放页圆角效果）。
- **README 截图/GIF**：在 `docs/` 下补充 2~3 张真实网页截图或 10 秒 GIF 动图（多号无感秒切、一键合并 MP4、5 套主题切换），比纯文字转化率提升 3~5 倍。
- **Greasy Fork / ScriptCat 双向引流**：在脚本站描述顶部保留 GitHub 仓库与 Issue 反馈入口；在仓库 README 顶部展示动态安装量徽章形成信任背书。

---

## 2. 社区发布文案模板（直接复制微调即可）

### 模板 A：V2EX（`分享创造` 节点）
**标题**：`开源了一个零依赖 B 站全能油猴脚本 BiliPulse：无感多账号秒切 + Worker 后台免 FFmpeg 合并下载 + 圆角毛玻璃`

**正文**：
```text
平时电脑刷 B 站经常要在大号、学习号之间来回切，官方点退出会直接注销服务端 SESSDATA；同时还想开 2.5x~3.5x 倍速、偶尔存个 4K 视频或纯音频、顺便换个好看点的毛玻璃主题。不想装一堆互相冲突的扩展，就自己撸了个 100% 零外部依赖的油猴脚本 BiliPulse（刚刚推到 v1.6.0）。

主要做了这几件事：
1. 多账号同时在线无感秒切：内置纯 JS ISO/IEC 18004 二维码引擎本地画码，扫码添号绝不互踢；支持静默不刷新切号和保进度重载切号，切换核验 UID，失败自动回滚原会话。
2. 0.1x~16x 自定义倍速：直接融入 B 站原生菜单，支持全局 / 按 UP 主独立记住 / 单视频记住，还有长按 ` 键临时冲刺倍速。
3. 免 FFmpeg 下载音视频（v1.6 升级）：内置 WBI 签名 + 纯 JS fMP4 无损合并器，支持 Web Worker 后台线程封装、≥24MB 自动 8MB 分块 Range 断点续传、实验性流式直写磁盘。
4. 5 套圆角毛玻璃美化包 + 三档性能模式（极简/均衡/精致）+ 夜间自动切极夜 + 按站点单独开关。
5. 其他顺手功能：听视频（15/30/60 分钟定时 + 媒体键）、画中画 Alt+P、字幕搜索空降、首页/搜索关键词与 up:作者名 与 /正则/ 屏蔽、可视化快捷键自定义及冲突检测。

工程上现在已拆成 src/ 18 个模块 + 零依赖构建脚本，GitHub Actions 每次提交都会用真实 FFmpeg/FFprobe 校验合并产物，并跑 Playwright 浏览器回归测试。

项目开源（MIT）：https://github.com/Daynight2U/bilipulse-userscript
Greasy Fork：https://greasyfork.org/zh-CN/scripts/612439
ScriptCat 脚本站：https://scriptcat.org/zh-CN/script-show-page/9807

欢迎体验、提 Issue 反馈，觉得顺手的话求个 Star ⭐！
```

### 模板 B：吾爱破解 (52pojie) / NodeSeek
**标题**：`[开源] BiliPulse v1.6.0 电脑端 B 站全能油猴脚本：多号秒切不互踢/16倍速/本地免FFmpeg下载/毛玻璃`

**要点**：
- 开篇直接贴 3 个安装渠道（强调国内推荐 ScriptCat 脚本猫）。
- 用精简列表列出核心痛点解决（尤其突出「不调用官方退出接口」「二维码本地绘制不上传」「Cookie 绝不离开浏览器」「导出配置不含 Cookie」打消安全顾虑）。
- 放上 2~3 张对比截图。

### 模板 C：B 站动态 / 专栏
- 建议标题：`把 6 个 B 站插件合成 1 个免费开源油猴脚本：多号秒切、4K下载、3倍速、毛玻璃全搞定`
- 重点展示：10 秒录屏演示「一键扫码加第二个号 → Alt+1/Alt+2 秒切不卡视频」和「一键下完音画合一 MP4」。
- 注意：专栏内引导评论区获取链接，避免正文外链触发风控。

---

## 3. 持续增长节奏
1. **每次发版打 Git Tag**（如 `git tag v1.6.1 && git push origin v1.6.1`），`.github/workflows/release.yml` 会自动生成带附件的 GitHub Release。
2. **优先快修 B 站改版导致的 Bug**：Greasy Fork 评论区与 GitHub Issue 及时响应是脚本口碑传播的关键。
3. **定期同步 README 动图与对比表**：保持首页「10 秒看懂 + 一键安装」原则。
