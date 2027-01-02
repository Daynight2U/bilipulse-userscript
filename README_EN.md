# ⚡ BiliPulse · All-in-One Bilibili Desktop Userscript

**A zero-dependency single-file userscript for desktop Bilibili: seamless multi-account switching without logout · 0.1x–16x custom speed · lossless Worker fMP4 downloader with chunked Range resume · rounded glassmorphism themes**

[![GreasyFork Version](https://img.shields.io/greasyfork/v/612439?style=for-the-badge&label=Greasy%20Fork&color=670000)](https://greasyfork.org/zh-CN/scripts/612439)
[![GreasyFork Installs](https://img.shields.io/greasyfork/dt/612439?style=for-the-badge&label=Installs&color=00aeec)](https://greasyfork.org/zh-CN/scripts/612439)
[![ScriptCat](https://img.shields.io/badge/🐱_ScriptCat-Install-00aeec?style=for-the-badge)](https://scriptcat.org/zh-CN/script-show-page/9807)
[![GitHub Install](https://img.shields.io/badge/🚀_GitHub_Raw-Install-fb7299?style=for-the-badge)](https://raw.githubusercontent.com/Daynight2U/bilipulse-userscript/main/bilipulse.user.js)
[![GitHub Stars](https://img.shields.io/github/stars/Daynight2U/bilipulse-userscript?style=for-the-badge&color=f59e0b)](https://github.com/Daynight2U/bilipulse-userscript/stargazers)
[![CI](https://img.shields.io/github/actions/workflow/status/Daynight2U/bilipulse-userscript/ci.yml?style=for-the-badge&label=CI%20Verify)](https://github.com/Daynight2U/bilipulse-userscript/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/License-MIT-22c55e?style=for-the-badge)](./LICENSE)

[简体中文 README](./README.md) · [Changelog](./CHANGELOG.md) · [Install](#-quick-install) · [Features](#-key-features) · [Development](#️-modular-architecture--build)

---

## ✨ Key Features

- **Seamless Multi-Account Switching**: Add accounts via an anonymous local pure-JS QR code encoder (ISO/IEC 18004) without logging out your active session. Supports silent no-reload switching, reload-with-resume, UID verification, automatic rollback on failure, native logout guard, cross-tab sync, and `Alt+1~9` quick switch.
- **0.1x–16.0x Custom Playback Speed**: Native `bpx-player` menu injection, `<video>` and `<bwp-video>` compatibility, global / **per-uploader** / per-video / session memory, long-press sprint speed, and mouse-wheel volume control.
- **Lossless Media Downloader & Batch Queue (No FFmpeg Required)**: Pure-JS MD5 + WBI signer, DASH (up to 4K/8K/HDR + Hi-Res FLAC) and single-MP4 support, **Multi-P / Collection / Bangumi / Playlist batch download queue** (select all / invert / from current, merged MP4 / audio-only / video-only, optional `showDirectoryPicker` streaming save, cancel & retry failed), **Web Worker zero-copy fMP4 muxer**, **8 MB chunked `Range` download with retry & strict integrity checks**, and 1-click FFmpeg command export.
- **Rounded Glassmorphism Theme Pack**: 5 presets (`midnight` default, `sakura`, `glacier`, `sunset`, custom wallpaper URL/upload), 3 performance tiers (`minimal` / `balanced` / `rich`), custom night hours (default 22:00–07:00 local time, equal times pause switching), per-host disable toggle, and automatic zero-radius in fullscreen.
- **Fullscreen pill** — The floating pill hides in browser and web fullscreen by default. Press Alt+B and open More → Settings to change this preference.
- **Listening Mode & Study Tools**: Standalone audio player with cover art, seek, volume, speed, optional live spectrum (automatically stops while paused or offscreen), 15/30/60 min sleep timer, MediaSession controls, and backup CDN fallback; **Picture-in-Picture** (`Alt+P`); subtitle keyword search & timestamp jump; HD screenshot (`Shift+S`); A-B loop; 300% WebAudio volume boost; mirror/rotate/filters; and video bookmarks.
- **Customization & Content Filtering**: Visual hotkey recorder with real-time conflict detection, homepage/search keyword filter (plain text, `up:author`, and `/regex/i`), ad/carousel cleanup, non-repeating Discovery (`破茧探索`) with custom topics, and non-sensitive JSON config export/import (never includes cookies).

## 🚀 Quick Install

Requires **Tampermonkey 5.0+** or **ScriptCat** (for `GM_cookie` `HttpOnly` `SESSDATA` switching):

- **Greasy Fork**: [Install BiliPulse](https://greasyfork.org/zh-CN/scripts/612439)
- **ScriptCat**: [Install BiliPulse](https://scriptcat.org/zh-CN/script-show-page/9807)
- **GitHub Raw**: [Direct Install `bilipulse.user.js`](https://raw.githubusercontent.com/Daynight2U/bilipulse-userscript/main/bilipulse.user.js)

## 🛠️ Modular Architecture & Build

Starting in **v1.6.0**, source code lives under `src/` (`src/core/*`, `src/modules/*`, `src/ui/*`, `src/main.js`) and builds into a single zero-dependency userscript written to both root `bilipulse.user.js` and `dist/bilipulse.user.js` via `scripts/build.mjs`.

```bash
npm run build         # Build bilipulse.user.js and dist/bilipulse.user.js from src/
npm run check:build   # Verify outputs match src/ byte-for-byte
npm test              # Build check + syntax + verify.mjs (FFmpeg) + regression.mjs
npm run test:browser  # Playwright Chromium player regression suite
```

## 📄 License

[MIT](./LICENSE) — Made by [Daynight2U](https://github.com/Daynight2U).
