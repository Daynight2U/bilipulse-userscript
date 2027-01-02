# BiliPulse

**给桌面版 B 站加一个控制面板。** 切换账号、调倍速、听视频、保存音视频，直接在当前页面完成。

**[从脚本猫安装](https://scriptcat.org/zh-CN/script-show-page/9807)　·　[从 Greasy Fork 安装](https://greasyfork.org/zh-CN/scripts/612439)　·　[安装 GitHub 最新版](https://raw.githubusercontent.com/Daynight2U/bilipulse-userscript/main/bilipulse.user.js)**

![BiliPulse 在 Edge 中的多账号、玻璃主题和倍速面板](./docs/promo/banner.png)

[English](./README_EN.md) · [更新日志](./CHANGELOG.md) · [快捷键](#快捷键) · [功能图集](./docs/promo/README.md) · [反馈问题](https://github.com/Daynight2U/bilipulse-userscript/issues)

## 第一次使用

1. 在桌面浏览器里安装 [Tampermonkey](https://www.tampermonkey.net/) 或 [脚本猫](https://scriptcat.org/)，选上方任一渠道安装 BiliPulse。
2. 刷新已打开的 B 站页面，按 **Alt + B** 或点击悬浮胶囊。
3. 打开一条视频试试。点「倍速」调整常用档位，点播放栏里的「听视频」切到独立音轨。

## 一段视频，两种看法

| 跟着画面学 | 放下屏幕听 |
| :--- | :--- |
| [![0.1 到 16 倍速和常用档位](./docs/promo/wide/03-speed.png)](./docs/promo/wide/03-speed.png) | [![听视频与睡眠定时](./docs/promo/wide/06-listen.png)](./docs/promo/wide/06-listen.png) |
| 可按视频或 UP 主记住倍速。在「更多 → 放映室工具」添加书签、设置 A-B 复读，或搜索可用字幕并跳转。 | 拖动进度条、前后跳 15 秒、调节倍速和音量，或设置 15、30、60 分钟后暂停。点「看视频」从当前进度切回。 |

点击听视频面板右上角的频谱图标，可开启或关闭实时频谱，偏好保存在本机。精致模式最多每秒绘制 30 帧，均衡模式最多 15 帧。极简模式或系统启用减少动态效果时，默认关闭频谱。暂停、切到后台或面板移出视口时停止分析。

频谱只分析当前音轨，不使用麦克风。浏览器或音源不支持分析时，仍可使用播放控件。没有可用的独立音轨时会返回视频。

## 换账号，接着看

按 **Alt + Q** 打开账号库，扫码添加另一个账号。默认静默切换，不刷新页面。需要让评论区、会员画质等页面状态一起更新时，选择「保进度重载切」。

> 多账号功能需要脚本管理器提供 `GM_cookie` 权限。登录凭证保存在本机的脚本存储中。**不要分享账号库备份**，其中包含登录凭证。普通配置导出不包含账号 Cookie。

## 把首页调成喜欢的样子

![同一首页分区导航关闭美化与开启极夜液态的对照](./docs/promo/wide/05-beauty.png)

- **美化**　默认使用极夜液态，也可选择晴空微樱、冰川银雾、奶油暖光或自己的壁纸。设备负载较高时，可调低毛玻璃效果。
- **定时切换**　在「美化」中先选白天的主题，再开启「定时切换极夜液态」。默认按本地时间 22:00 至次日 07:00 生效，起止时间可精确到分钟，设为相同时间则暂停切换。
- **全屏隐藏胶囊**　全屏和网页全屏默认隐藏悬浮胶囊，退出时恢复原设置。按 Alt + B 打开面板，在「更多 → 增强与净化」中可关闭此功能。
- **更多 → 增强与净化**　隐藏首页大轮播和侧边推广，按关键词或 UP 主过滤卡片。
- **更多 → 破茧探索**　从本地题库抽取跨领域话题，点击后打开 B 站搜索。搜索结果由 B 站排序。

## 保存音视频

在视频页按 **Alt + D**，从当前账号可用的画质和音轨中选择。可以单独保存音频或视频，也可以在本地合成 MP4。遇到多 P 视频、合集、番剧或播单时，下方会自动出现**批量下载队列**，支持勾选多集、顺序下载、随时取消与重试失败项。

[查看下载面板](./docs/promo/wide/04-download.png) · [查看全部实拍图](./docs/promo/README.md)

<details>
<summary>大文件、画质和下载失败</summary>

- 可用画质取决于账号权限和视频本身。切换账号后，可点「重新解析」刷新选项。
- 分块下载支持重试。浏览器合并大文件仍需要内存，长视频可分轨下载，或在面板中复制 FFmpeg 命令到本地执行。
- 请只保存有权下载的内容，遵守平台规则和作者授权。

</details>

## 快捷键

| 默认按键 | 操作 |
| --- | --- |
| `Alt + B` / `Alt + Q` / `Alt + D` | 控制面板 / 账号库 / 下载 |
| `Alt + 1` 至 `Alt + 9` | 切到账号库对应位置 |
| `Z` | 原速与自定义倍速切换 |
| `X` / `C` | 降低 / 提高倍速 |
| 长按反引号键 | 临时加速，松开恢复 |
| `Alt + P` / `Shift + S` | 画中画 / 保存当前画面为 PNG |

在「更多 → 增强与净化」修改快捷键并检查冲突。账号数字键为保留组合，临时加速键在「倍速」页设置。

<details>
<summary>安装排查与配置迁移</summary>

- 页面没有胶囊时，检查脚本管理器是否启用 BiliPulse 并允许访问 B 站，再刷新页面。也可从脚本管理器菜单打开控制面板。
- 提示缺少 Cookie 权限时，请检查管理器对 `GM_cookie` 的支持。只用倍速、美化等功能时无需添加账号。
- 播放器滚轮调音量默认仅在全屏和网页全屏生效，普通/宽屏模式下滑可正常浏览评论区。如需调整，前往「更多 → 增强与净化 → 播放器滚轮调节音量」。
- 在「更多 → 增强与净化」导出或导入配置，可迁移倍速记忆、书签、屏蔽词和探索偏好。配置文件仍可能包含个人偏好，请妥善保管。

</details>

<details>
<summary>开发与测试</summary>

使用 Node.js 22 或更高版本。修改 [src](./src) 里的模块，通过 [构建脚本](./scripts/build.mjs) 同步生成根目录和 dist 下的单文件。用户安装时无需额外运行环境。

```sh
npm run build
npm test
npm run test:browser
```

音视频校验使用 FFmpeg 和 FFprobe。浏览器测试使用 Playwright 与 Chromium，可用 `BP_PLAYWRIGHT` 和 `BP_CHROMIUM` 指定模块目录和浏览器路径。详见 [CI 配置](./.github/workflows/ci.yml)。

</details>

[MIT 许可](./LICENSE) · [提交建议](https://github.com/Daynight2U/bilipulse-userscript/issues/new/choose) · [支持项目](https://github.com/Daynight2U/bilipulse-userscript)
