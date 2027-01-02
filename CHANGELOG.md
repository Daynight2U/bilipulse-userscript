# Changelog

All notable changes to **BiliPulse** are documented in this file.

## [1.8.0] - 2027-01-02

- 重做听视频面板，显示视频封面、标题和 UP 主，提供进度、前后跳 15 秒、音量、倍速、睡眠定时及返回视频按钮。
- 支持可关闭的实时音频频谱，按性能档位限制帧率，后台及离屏时释放分析资源。跨域限制或浏览器缺少分析接口时保留普通播放。
- 全面适配 B 站二级与衍生页面圆角毛玻璃美化：直播（`live.bilibili.com` 首页/分区/直播间）、游戏中心（新增 `*.biligame.com` `@match`）、会员购（`show.bilibili.com`）、漫画壳层（`manga.bilibili.com`，不动阅读器画布）、番剧/影视（`/anime` 等）、热门/排行榜（`/v/popular/*`）、课堂（`/cheese/*`）、专栏/历史/空间及页脚，补齐 `--v_*` 与 `--Ga0_s..Ga10` 深色令牌及搜索框可读性。

## [1.7.1] - 2026-12-30

- 支持自定义极夜主题起止时间，跨午夜自动生效，到点恢复所选主题，无需刷新页面。
- 新增全屏隐藏悬浮胶囊开关，支持浏览器全屏及网页全屏，退出后保留原有隐藏偏好。

## [1.7.0] - 2026-12-28

### Added
- **Multi-P / Collection / Bangumi / Playlist Batch Download Queue (`MediaDownloader`)**:
  - Automatically discovers multi-P `pages`, `ugc_season` collections, Bangumi `episodes`, and `/list/` or `/medialist/play/` playlists with zero extra dependencies.
  - Provides quick selection (`全选` / `反选` / `从当前往后` / `清空`), format targets (`音画合一 MP4` / `仅纯音频` / `仅纯视频`), quality caps, sequential low-memory execution reusing Worker fMP4 muxing + chunked `Range` resume + integrity checks, optional `showDirectoryPicker` direct-to-disk saving, per-episode live status badges, instant cancellation, and one-click `重试失败/取消项`.
  - Properly selects M4A over FLAC (`30251`) when muxing MP4 so output remains ISO-BMFF compliant, while still allowing FLAC downloads in audio-only mode; added `aid` fallback for `av`-only collection entries.

### Fixed
- **Wheel Volume Scope (`wheelVolumeFullOnly`)**: Mouse-wheel volume adjustment over the player now activates **only in Fullscreen and Web Fullscreen** by default, so scrolling over the video in normal or wide mode smoothly scrolls down to the comment section. Added a 3-mode selector in Settings (`仅全屏 / 网页全屏` / `所有模式均生效` / `关闭`).

## [1.6.2] - 2026-12-27

### Fixed
- **Full-File Download Integrity Validation (`MediaDownloader.downloadBinarySingle`)**: Strictly accepts only complete `200` responses or full-span `206` responses (`0..total-1/total`), validates response `byteLength` against `Content-Length`, `expectedBytes`, and computable progress total, and passes `{ expectedBytes: total }` on `downloadChunkedSingle` fallback so truncated responses are always rejected and retried/failed over.
- **Reused Video Card Keyword Re-Filtering (`PageEnhancer`)**: Added `getOutermostCard()` so filtering always reconciles outer `.feed-card` and inner `.bili-video-card` hide flags together, added an on-demand `{ characterData: true, subtree: true }` observer active only on filterable pages when keywords exist (zero overhead on `/video/` pages), and handled `removedNodes` inside reused cards.

## [1.6.1] - 2026-12-27

### Fixed
- **Homepage Keyword Filter CSS Override**: Excluded `[data-bp-kw-hidden="1"]` and `:has([data-bp-kw-hidden="1"])` from the `hideHomeCarousel` `display: block !important` rule and raised specificity of keyword-hide CSS so matched cards always stay hidden.
- **Dynamic Scroll Card Filtering**: Added incremental `filterRoots` tracking in `PlayerEngine.startObserver()` (no full-document rescan on unrelated mutations) so newly loaded homepage/search video cards are filtered automatically on the next frame.
- **Download Disk Write Cancellation**: Propagated `AbortSignal` into `saveChunksToDisk()` across all 4 download paths, slicing large single-track writes into 4 MB subarrays, aborting immediately before/after writes and before `close()`, and calling `writable.abort()` instead of committing partial files.
- **Strict `Content-Range` Validation in Chunked Download**: Added `parseContentRange()` validating exact `start`, `end`, and `total` on both the initial `bytes=0-0` probe and every subsequent `206` chunk (plus verifying byte 0 on `200` fallback) so corrupted/misaligned CDN slices are rejected and retried or failed over.
- **Listen Mode Auto-Continue Infinite Retry**: Reset `listenAutoContinue = false` and recorded `listenFailedKey` on failure, guarded `tickAttach()` with `listenAttemptedKey` / `listenFailedKey` (manual button click clears guards), added `120ms` retry backoff between backup audio URLs, and preserved remaining sleep timer across multi-P switches.

## [1.6.0] - 2026-12-27

### Added (Modular Architecture & v1.5.0/v1.6.0 Roadmap Complete)
- **Modular `src/` Build Pipeline**: Split the monolithic 8,200+ line script into 18 clean ES modules under `src/core/*`, `src/modules/*`, `src/ui/*`, and `src/main.js`, plus zero-dependency bundler `scripts/build.mjs`. Builds identical single-file outputs to both root `bilipulse.user.js` (preserving Greasy Fork / ScriptCat auto-sync URLs) and `dist/bilipulse.user.js`, with `npm run check:build` enforced in CI.
- **Web Worker Zero-Copy fMP4 Muxer (`Fmp4Muxer.muxInWorker`)**: Performs lossless fMP4 muxing in an inline Blob Worker with Transferable `ArrayBuffer`s, a CSP-safe startup handshake before transferring buffers, instant `worker.terminate()` on abort, and automatic fallback to main-thread `muxAsync`.
- **Chunked HTTP `Range` Download & Per-Chunk Retry/Resume**: Streams ≥24 MB files in 8 MB chunks when the CDN returns `206 Partial Content`, retrying only failed chunks up to 3 times without re-downloading completed segments, with seamless fallback to single-request download.
- **Streaming Disk Write (Experimental)**: Supports File System Access API (`showSaveFilePicker`) to write chunks straight to disk without assembling a full-file Blob in RAM, prompting early while user activation is active.
- **Customizable Hotkeys & Real-Time Conflict Detection (`HotkeyUtils`)**: Click-to-record UI for 8 global/player shortcuts, `Esc` cancel, clear binding, live collision detection across actions, `sprintKey`, and reserved `Alt+1~9` quick account keys.
- **Picture-in-Picture Enhancement (`Alt+P`)**: Toggle PiP from hotkey or Lab panel with automatic playback-rate sync and graceful `<bwp-video>` WASM fallback notices.
- **Homepage & Search Keyword / UP Author Filter**: Hide matching video cards cleanly via plain case-insensitive text, `up:author` prefix, or `/regex/i` syntax (with safe fallback for invalid regexes).
- **Open-Source Repo Polish**: Added `README_EN.md`, `CHANGELOG.md`, GitHub Issue templates, and automated Tag Release workflow (`.github/workflows/release.yml`); added a non-intrusive `⭐ GitHub 点 Star / 反馈建议` menu entry.

### Verified
- `npm test`: build consistency check (`check:build`), `node --check`, `tests/verify.mjs` (QR, CookieParser, SpeedUtils, HotkeyUtils, WBI MD5, ThemePack, PageEnhancer filter, real FFmpeg/FFprobe mux + worker fallback), and 41/41 `tests/regression.mjs` tests passed.

## [1.4.0] - 2026-12-26
- Added **Per-Uploader Speed Memory** (`per_uploader` keyed by `mid`), **Auto Best Accessible Quality**, **Mouse Wheel Volume**, **Subtitle Text Search & Jump**, and **Non-Sensitive Config JSON Export/Import**.
- Enhanced **Listen Mode** with 15/30/60 min sleep timer, MediaSession controls, and multi-P auto-continue.
- Enhanced **Discovery (`破茧探索`)** with custom topics, like/dislike category weights, and recent topic deduplication.
- Enhanced **ThemePack** with 3 performance tiers (`minimal` / `balanced` / `rich`), automatic night mode (22:00–07:00), and per-host disable toggle.
- Enhanced **MediaDownloader** with estimated merged size, ≥300 MB warning, zero-copy `subarray` `muxAsync`, cancellable muxing, retry + backup CDN fallback.

## [1.3.1] - 2026-12-25
- Fixed `ReferenceError: media is not defined` inside the DOM observer.
- Scoped player MutationObserver to the player container and throttled background checks.
- Improved Listen Mode backup audio URL fallback and Playwright CI browser tests.

## [1.3.0] - 2026-12-25
- Added Listen Mode (`听视频`), homepage carousel hiding, `破茧探索`, and Star prompt.
- Fixed `message.bilibili.com` dark mode adaptation, `search.bilibili.com` dropdown stacking order, and rounded top video corners.

## [1.0.0 – 1.2.0] - Initial Releases
- Multi-account seamless switching with pure-JS local QR code engine, `0.1x–16x` custom speed, pure-JS WBI + fMP4 muxer downloader, 5 rounded glassmorphism presets, screenshot, A-B loop, 300% audio boost, mirror/rotate/filters, and bookmarks.
