// ==UserScript==
// @name         BiliPulse · B站全能助手（多账号秒切/倍速/下载/毛玻璃）
// @name:en      BiliPulse · Bilibili Suite (Multi-Account / Speed / Download / Glass)
// @namespace    https://github.com/Daynight2U/bilipulse-userscript
// @version      1.8.0
// @description  【零依赖单文件】电脑端 Bilibili(哔哩哔哩) 全能油猴脚本：多账号同时在线无感秒切（本地扫码添号永不互踢、静默/保进度切、防误退）、0.1x~16x自由倍速与UP主独立记忆、高清视频与纯音频无损下载（WBI签名+Worker后台fMP4合并+分块续传+流式直写）、5套圆角毛玻璃美化、画中画、自定义快捷键冲突检测、首页/搜索关键词与UP主屏蔽、字幕搜索与听视频。
// @description:en Zero-dependency Bilibili desktop userscript: seamless multi-account switching without logout, 0.1x-16x custom playback speed, lossless MP4/M4A/FLAC downloader with Worker fMP4 muxer & chunked Range resume, glassmorphism themes, PiP, custom hotkeys, keyword/UP filter & subtitle search.
// @author       Daynight2U
// @homepageURL  https://github.com/Daynight2U/bilipulse-userscript
// @supportURL   https://github.com/Daynight2U/bilipulse-userscript/issues
// @tag          bilibili
// @tag          B站
// @tag          多账号切换
// @tag          自定义倍速
// @tag          视频下载
// @tag          音频下载
// @tag          毛玻璃美化
// @match        https://www.bilibili.com/*
// @match        https://bilibili.com/*
// @match        https://*.bilibili.com/*
// @match        https://www.biligame.com/*
// @match        https://*.biligame.com/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        GM_cookie
// @grant        GM.cookie
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @connect      api.bilibili.com
// @connect      passport.bilibili.com
// @connect      bilibili.com
// @connect      *.bilibili.com
// @connect      *.bilivideo.com
// @connect      *.bilivideo.cn
// @connect      *.hdslb.com
// @connect      *.akamaized.net
// @connect      *
// @run-at       document-end
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  // 防止在 iframe 中重复挂载 UI（保留顶层窗口运行）
  const IS_TOP_WINDOW = (function () {
    try {
      return window.self === window.top;
    } catch {
      return false;
    }
  })();

  const isTest = typeof document === 'undefined' && typeof globalThis.__BILIPULSE_TEST_HOOK__ === 'function';
  if (!IS_TOP_WINDOW && !isTest) {
    return;
  }

  // ============================================================================
  // 1. 常量与默认配置
  // ============================================================================
  const APP_NAME = 'BiliPulse';
  const STORAGE_KEYS = {
    ACCOUNTS: 'bp_accounts_v1',
    ACTIVE_UID: 'bp_active_uid_v1',
    SETTINGS: 'bp_settings_v1',
    VIDEO_SPEEDS: 'bp_video_speeds_v1',
    UPLOADER_SPEEDS: 'bp_uploader_speeds_v1',
    BOOKMARKS: 'bp_bookmarks_v1',
    DISCOVERY_PREFS: 'bp_discovery_prefs_v1',
    SWITCH_EVENT: 'bp_switch_event_v1',
    SESSION_CHANGE: 'bp_session_change_v1',
    UI_POS: 'bp_ui_pos_v1',
  };

  const RESUME_SESSION_KEY = 'bp_resume_state_v1';

  const AUTH_COOKIE_NAMES = [
    'SESSDATA',
    'bili_jct',
    'DedeUserID',
    'DedeUserID__ckMd5',
    'sid',
  ];

  const NATIVE_BILI_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

  const DEFAULT_HOTKEYS = {
    toggleDrawer: 'Alt+KeyB',
    openAccounts: 'Alt+KeyQ',
    openDownload: 'Alt+KeyD',
    togglePip: 'Alt+KeyP',
    speedUp: 'KeyC',
    speedDown: 'KeyX',
    speedToggle: 'KeyZ',
    screenshot: 'Shift+KeyS',
  };

  const DEFAULT_SETTINGS = {
    // 多账号设置
    switchMode: 'silent', // 'silent' (零打断不刷新) | 'reload' (保进度重载同步)
    protectNativeLogout: true, // 拦截官方退出登录按钮防误销 Cookie
    autoCaptureAccount: true, // 自动捕获当前已登录账号存入账号库

    // 倍速设置
    speedPresets: [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 4.0],
    currentSpeed: 1.0,
    lastCustomSpeed: 2.0,
    speedRememberMode: 'global', // 'global' | 'per_video' | 'session'
    speedStep: 0.25,
    sprintSpeed: 3.5, // 长按临时冲刺倍速
    sprintKey: 'Backquote', // 默认长按 ` 键（Esc下方）；可选 'ArrowRight' 或 'Backquote'
    enableSpeedHotkeys: true,
    injectNativeRateMenu: true,

    // 播放器 & 页面增强
    autoScreenMode: 'none', // 'none' | 'wide' | 'web'
    autoBestQuality: false, // 打开视频自动选择当前账号可用的最高画质
    wheelVolume: true, // 鼠标悬停播放器滚轮直接调节音量
    wheelVolumeFullOnly: true, // 默认仅在全屏/网页全屏下滚轮调音量，普通/宽屏不阻断下滑看评论区
    hideHomeAds: true,
    hideHomeCarousel: true,
    hideRightPromo: true,
    hideDownloadTip: true,
    hideEndOverlay: false,
    autoCloseLoginModal: false,
    autoDockPill: false,
    pillHidden: false,
    listenSpectrum: null, // 未指定时遵循极简和减少动态效果偏好
    hidePillFullscreen: true,

    // 下载引擎设置
    chunkedDownload: true, // 大文件 (>=24MB) 自动分块 Range 下载并支持单块重试续传
    useWorkerMux: true, // 优先在后台 Web Worker 中执行 fMP4 无损合并
    preferStreamSave: false, // 实验性：使用 showSaveFilePicker 流式直写磁盘

    // 自定义快捷键与首页屏蔽词
    hotkeys: { ...DEFAULT_HOTKEYS },
    filterKeywords: [],

    // 圆角毛玻璃美化包设置
    glassEnabled: true,
    glassPreset: 'midnight', // 'sakura' | 'midnight' | 'glacier' | 'sunset' | 'custom'
    glassPerfTier: 'rich', // 'minimal' (极简无模糊) | 'balanced' (均衡轻模糊) | 'rich' (精致完整)
    glassAutoNight: false,
    glassNightStart: '22:00',
    glassNightEnd: '07:00',
    glassDisabledHosts: [], // 单独禁用美化的 B 站子域列表，如 ['live.bilibili.com']
    glassDarkTone: false, // 自定义壁纸模式下选用深色或亮色毛玻璃卡片
    glassRadius: 14, // 全局圆角 (8 ~ 24 px)
    glassBlur: 20, // 毛玻璃模糊度 (4 ~ 32 px)
    glassOpacity: 76, // 玻璃背景不透明度 (35 ~ 92 %)
    glassHoverLift: true, // 视频卡片悬停微浮高光动效
    glassPlayerGlow: false, // 播放器柔光微韵边框（默认关闭，采用干净影院阴影）
    glassWallpaperUrl: '', // 自定义背景图 URL 或上传 DataURL
    glassWallpaperDim: 22, // 壁纸暗度遮罩 (0 ~ 75 %)
  };

  const TRACKING_QUERY_PARAMS = new Set([
    'spm_id_from',
    'vd_source',
    'buvid',
    'from_spmid',
    'is_story_h5',
    'mid',
    'p_id',
    'plat_id',
    'share_from',
    'share_medium',
    'share_plat',
    'share_session_id',
    'share_source',
    'share_tag',
    'spmid',
    'timestamp',
    'unique_k',
    'up_id',
    'bbid',
    'ts',
    'seid',
    'search_source',
    'from_source',
    'msource',
    'csource',
    'trackid',
    'rt',
    'launch_id',
    'source_from',
    'vt',
  ]);

  // ============================================================================
  // 2. 纯 JS 零依赖 ISO/IEC 18004 二维码生成引擎 (Versions 1~10, ECC M / L)
  //    完全本地渲染，绝不将登录二维码 URL 发送至任何第三方服务器
  // ============================================================================
  const QRCodeEngine = (function () {
    // GF(256) with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    {
      let x = 1;
      for (let i = 0; i < 255; i++) {
        EXP[i] = x;
        LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
      }
      for (let i = 255; i < 512; i++) {
        EXP[i] = EXP[i - 255];
      }
    }

    function gfMul(a, b) {
      if (a === 0 || b === 0) return 0;
      return EXP[LOG[a] + LOG[b]];
    }

    function rsGeneratorPoly(degree) {
      let poly = [1];
      for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = EXP[i];
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsComputeRemainder(data, ecCount) {
      const gen = rsGeneratorPoly(ecCount);
      const rem = new Uint8Array(ecCount);
      for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        for (let j = 0; j < ecCount - 1; j++) {
          rem[j] = rem[j + 1];
        }
        rem[ecCount - 1] = 0;
        if (factor !== 0) {
          for (let j = 0; j < ecCount; j++) {
            rem[j] ^= gfMul(gen[j + 1], factor);
          }
        }
      }
      return rem;
    }

    // [version, ecLevel ('M'|'L'), ecFormatBits, totalDataCodewords, ecPerBlock, g1Blocks, g1DataLen, g2Blocks, g2DataLen]
    const VERSION_SPECS = [
      [1, 'M', 0b00, 16, 10, 1, 16, 0, 0],
      [2, 'M', 0b00, 28, 16, 1, 28, 0, 0],
      [3, 'M', 0b00, 44, 26, 1, 44, 0, 0],
      [4, 'M', 0b00, 64, 18, 2, 32, 0, 0],
      [5, 'M', 0b00, 86, 24, 2, 43, 0, 0],
      [6, 'M', 0b00, 108, 16, 4, 27, 0, 0],
      [7, 'M', 0b00, 124, 18, 4, 31, 0, 0],
      [8, 'M', 0b00, 154, 22, 2, 38, 2, 39],
      [9, 'M', 0b00, 182, 22, 3, 36, 2, 37],
      [10, 'M', 0b00, 216, 26, 4, 43, 1, 44],
      [10, 'L', 0b01, 274, 18, 2, 68, 2, 69],
    ];

    const ALIGNMENT_CENTERS = {
      1: [],
      2: [6, 18],
      3: [6, 22],
      4: [6, 26],
      5: [6, 30],
      6: [6, 34],
      7: [6, 22, 38],
      8: [6, 24, 42],
      9: [6, 26, 46],
      10: [6, 28, 50],
    };

    function encodeUtf8(str) {
      if (typeof TextEncoder !== 'undefined') {
        return Array.from(new TextEncoder().encode(str));
      }
      const bytes = [];
      for (let i = 0; i < str.length; i++) {
        let code = str.charCodeAt(i);
        if (code < 0x80) {
          bytes.push(code);
        } else if (code < 0x800) {
          bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        } else {
          bytes.push(
            0xe0 | (code >> 12),
            0x80 | ((code >> 6) & 0x3f),
            0x80 | (code & 0x3f)
          );
        }
      }
      return bytes;
    }

    function selectSpec(byteLen) {
      for (const spec of VERSION_SPECS) {
        const version = spec[0];
        const totalDataCW = spec[3];
        const countBits = version <= 9 ? 8 : 16;
        const maxBits = totalDataCW * 8;
        const neededBits = 4 + countBits + byteLen * 8;
        if (neededBits <= maxBits) {
          return spec;
        }
      }
      throw new Error('QR payload exceeds max supported length (271 bytes)');
    }

    function buildDataCodewords(bytes, spec) {
      const version = spec[0];
      const totalDataCW = spec[3];
      const countBits = version <= 9 ? 8 : 16;
      const bits = [];

      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) {
          bits.push((val >>> i) & 1);
        }
      };

      // Mode indicator: Byte mode = 0100
      pushBits(0b0100, 4);
      // Character count indicator
      pushBits(bytes.length, countBits);
      // Payload bytes
      for (const b of bytes) {
        pushBits(b, 8);
      }
      // Terminator (up to 4 zero bits)
      const totalBits = totalDataCW * 8;
      const termLen = Math.min(4, totalBits - bits.length);
      pushBits(0, termLen);
      // Pad to byte boundary
      while (bits.length % 8 !== 0) {
        bits.push(0);
      }
      // Convert to codewords
      const codewords = [];
      for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let b = 0; b < 8; b++) {
          byte = (byte << 1) | bits[i + b];
        }
        codewords.push(byte);
      }
      // Pad codewords 0xEC, 0x11
      const padBytes = [0xec, 0x11];
      let padIdx = 0;
      while (codewords.length < totalDataCW) {
        codewords.push(padBytes[padIdx & 1]);
        padIdx++;
      }
      return codewords;
    }

    function interleaveBlocks(dataCodewords, spec) {
      const ecPerBlock = spec[4];
      const g1Blocks = spec[5];
      const g1DataLen = spec[6];
      const g2Blocks = spec[7];
      const g2DataLen = spec[8];

      const dataBlocks = [];
      const ecBlocks = [];
      let offset = 0;

      for (let i = 0; i < g1Blocks; i++) {
        const block = dataCodewords.slice(offset, offset + g1DataLen);
        offset += g1DataLen;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeRemainder(block, ecPerBlock));
      }
      for (let i = 0; i < g2Blocks; i++) {
        const block = dataCodewords.slice(offset, offset + g2DataLen);
        offset += g2DataLen;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeRemainder(block, ecPerBlock));
      }

      const finalBytes = [];
      const maxDataLen = Math.max(g1DataLen, g2DataLen);
      for (let col = 0; col < maxDataLen; col++) {
        for (let b = 0; b < dataBlocks.length; b++) {
          if (col < dataBlocks[b].length) {
            finalBytes.push(dataBlocks[b][col]);
          }
        }
      }
      for (let col = 0; col < ecPerBlock; col++) {
        for (let b = 0; b < ecBlocks.length; b++) {
          finalBytes.push(ecBlocks[b][col]);
        }
      }
      return finalBytes;
    }

    function computeFormatBits(ecFormatBits, maskPattern) {
      const data = (ecFormatBits << 3) | maskPattern;
      let rem = data << 10;
      const poly = 0x537;
      for (let i = 14; i >= 10; i--) {
        if ((rem >>> i) & 1) {
          rem ^= poly << (i - 10);
        }
      }
      return ((data << 10) | rem) ^ 0x5412;
    }

    function computeVersionBits(version) {
      let rem = version << 12;
      const poly = 0x1f25;
      for (let i = 17; i >= 12; i--) {
        if ((rem >>> i) & 1) {
          rem ^= poly << (i - 12);
        }
      }
      return (version << 12) | rem;
    }

    function applyMaskFormula(mask, r, c) {
      switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return false;
      }
    }

    function buildBaseMatrix(version) {
      const size = 17 + 4 * version;
      // modules: 0 (light) or 1 (dark); isFunc: true if reserved function module
      const modules = Array.from({ length: size }, () => new Uint8Array(size));
      const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

      const setFunc = (r, c, dark) => {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        modules[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
      };

      const drawFinder = (top, left) => {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const r = top + dr;
            const c = left + dc;
            if (r < 0 || c < 0 || r >= size || c >= size) continue;
            const isOuterBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
            const isRing =
              !isOuterBorder &&
              (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
                (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
            setFunc(r, c, isRing);
          }
        }
      };

      // 3 Finder patterns + separators
      drawFinder(0, 0);
      drawFinder(0, size - 7);
      drawFinder(size - 7, 0);

      // Timing patterns
      for (let i = 8; i < size - 8; i++) {
        const dark = i % 2 === 0;
        setFunc(6, i, dark);
        setFunc(i, 6, dark);
      }

      // Alignment patterns
      const centers = ALIGNMENT_CENTERS[version] || [];
      for (const cr of centers) {
        for (const cc of centers) {
          // Skip overlapping with 3 finder patterns
          if (
            (cr <= 8 && cc <= 8) ||
            (cr <= 8 && cc >= size - 9) ||
            (cr >= size - 9 && cc <= 8)
          ) {
            continue;
          }
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const dist = Math.max(Math.abs(dr), Math.abs(dc));
              setFunc(cr + dr, cc + dc, dist === 2 || dist === 0);
            }
          }
        }
      }

      // Dark module (4*V + 9, 8)
      setFunc(4 * version + 9, 8, true);

      // Reserve format info areas
      for (let i = 0; i <= 8; i++) {
        if (i !== 6) {
          isFunc[8][i] = 1;
          isFunc[i][8] = 1;
        }
      }
      for (let i = 0; i < 8; i++) {
        isFunc[8][size - 1 - i] = 1;
      }
      for (let i = 0; i < 7; i++) {
        isFunc[size - 1 - i][8] = 1;
      }

      // Version info (V >= 7)
      if (version >= 7) {
        const vBits = computeVersionBits(version);
        for (let i = 0; i < 18; i++) {
          const bit = (vBits >>> i) & 1;
          const a = Math.floor(i / 3);
          const b = (i % 3) + size - 11;
          setFunc(a, b, bit === 1);
          setFunc(b, a, bit === 1);
        }
      }

      return { size, modules, isFunc };
    }

    function writeFormatInfo(modules, size, ecFormatBits, maskPattern) {
      const bits = computeFormatBits(ecFormatBits, maskPattern);
      // Bit 14 (MSB) to Bit 0 (LSB)
      // Copy 1: around top-left finder
      const topLeftCoords = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
        [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
      ];
      // Copy 2: bottom-left vertical (bits 14..8) & top-right horizontal (bits 7..0)
      const secondCoords = [
        [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
        [size - 5, 8], [size - 6, 8], [size - 7, 8],
        [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5],
        [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
      ];
      for (let i = 0; i < 15; i++) {
        const bit = (bits >>> (14 - i)) & 1;
        const [r1, c1] = topLeftCoords[i];
        const [r2, c2] = secondCoords[i];
        modules[r1][c1] = bit;
        modules[r2][c2] = bit;
      }
    }

    function placeDataBits(modules, isFunc, size, finalBytes) {
      let bitIdx = 0;
      const totalBits = finalBytes.length * 8;
      let upward = true;

      for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
        if (rightCol === 6) rightCol = 5; // skip vertical timing column
        for (let step = 0; step < size; step++) {
          const r = upward ? size - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = rightCol - dx;
            if (!isFunc[r][c]) {
              let bit = 0;
              if (bitIdx < totalBits) {
                bit = (finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
                bitIdx++;
              }
              modules[r][c] = bit;
            }
          }
        }
        upward = !upward;
      }
    }

    function computePenalty(modules, size) {
      let penalty = 0;
      // Rule 1: 5+ consecutive same-color modules in row/col
      for (let r = 0; r < size; r++) {
        let runLen = 1;
        for (let c = 1; c < size; c++) {
          if (modules[r][c] === modules[r][c - 1]) {
            runLen++;
          } else {
            if (runLen >= 5) penalty += 3 + (runLen - 5);
            runLen = 1;
          }
        }
        if (runLen >= 5) penalty += 3 + (runLen - 5);
      }
      for (let c = 0; c < size; c++) {
        let runLen = 1;
        for (let r = 1; r < size; r++) {
          if (modules[r][c] === modules[r - 1][c]) {
            runLen++;
          } else {
            if (runLen >= 5) penalty += 3 + (runLen - 5);
            runLen = 1;
          }
        }
        if (runLen >= 5) penalty += 3 + (runLen - 5);
      }
      // Rule 2: 2x2 blocks of same color
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = modules[r][c];
          if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
            penalty += 3;
          }
        }
      }
      // Rule 3: Finder-like 1:1:3:1:1 patterns
      const patA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
      const patB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c <= size - 11; c++) {
          let mA = true, mB = true;
          for (let k = 0; k < 11; k++) {
            if (modules[r][c + k] !== patA[k]) mA = false;
            if (modules[r][c + k] !== patB[k]) mB = false;
            if (!mA && !mB) break;
          }
          if (mA || mB) penalty += 40;
        }
      }
      for (let c = 0; c < size; c++) {
        for (let r = 0; r <= size - 11; r++) {
          let mA = true, mB = true;
          for (let k = 0; k < 11; k++) {
            if (modules[r + k][c] !== patA[k]) mA = false;
            if (modules[r + k][c] !== patB[k]) mB = false;
            if (!mA && !mB) break;
          }
          if (mA || mB) penalty += 40;
        }
      }
      // Rule 4: Dark balance
      let darkCount = 0;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          darkCount += modules[r][c];
        }
      }
      const total = size * size;
      const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
      penalty += k * 10;
      return penalty;
    }

    function encode(text) {
      const bytes = encodeUtf8(text);
      const spec = selectSpec(bytes.length);
      const version = spec[0];
      const ecLevel = spec[1];
      const ecFormatBits = spec[2];

      const dataCW = buildDataCodewords(bytes, spec);
      const finalBytes = interleaveBlocks(dataCW, spec);
      const { size, modules: baseModules, isFunc } = buildBaseMatrix(version);
      placeDataBits(baseModules, isFunc, size, finalBytes);

      let bestMask = 0;
      let bestPenalty = Infinity;
      let bestModules = null;

      for (let mask = 0; mask < 8; mask++) {
        const candidate = baseModules.map((row) => new Uint8Array(row));
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (!isFunc[r][c] && applyMaskFormula(mask, r, c)) {
              candidate[r][c] ^= 1;
            }
          }
        }
        writeFormatInfo(candidate, size, ecFormatBits, mask);
        const score = computePenalty(candidate, size);
        if (score < bestPenalty) {
          bestPenalty = score;
          bestMask = mask;
          bestModules = candidate;
        }
      }

      return {
        version,
        ecLevel,
        mask: bestMask,
        size,
        modules: bestModules,
      };
    }

    function renderToCanvas(canvas, text, pixelSize = 200) {
      const qr = encode(text);
      const quiet = 4;
      const totalModules = qr.size + quiet * 2;
      const scale = Math.max(2, Math.floor(pixelSize / totalModules));
      const actualSize = totalModules * scale;

      canvas.width = actualSize;
      canvas.height = actualSize;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, actualSize, actualSize);
      ctx.fillStyle = '#111827';

      for (let r = 0; r < qr.size; r++) {
        for (let c = 0; c < qr.size; c++) {
          if (qr.modules[r][c]) {
            ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
          }
        }
      }
      return qr;
    }

    return { encode, renderToCanvas, computeFormatBits, computeVersionBits };
  })();

  // ============================================================================
  // 3. 工具函数：Cookie 解析、链接净化、倍速规范化、时间格式化
  // ============================================================================
  const CookieParser = {
    parseSetCookieHeaders(rawHeaders) {
      const result = {};
      if (!rawHeaders) return result;
      const lines = rawHeaders.split(/\r?\n/);
      for (const line of lines) {
        const match = line.match(/^set-cookie:\s*([^=;\s]+)=([^;]*)/i);
        if (!match) continue;
        const name = match[1].trim();
        const value = match[2].trim();
        if (AUTH_COOKIE_NAMES.includes(name) && value) {
          result[name] = value;
        }
      }
      return result;
    },

    parsePollUrlCookies(pollUrl) {
      const result = {};
      if (!pollUrl) return result;
      try {
        const u = new URL(pollUrl);
        for (const name of AUTH_COOKIE_NAMES) {
          const val = u.searchParams.get(name);
          if (val) result[name] = val;
        }
      } catch {
        // ignore invalid url
      }
      return result;
    },

    parseManualCookieString(str) {
      const result = {};
      if (!str || typeof str !== 'string') return result;
      const cleaned = str.trim().replace(/^Cookie:\s*/i, '');
      const parts = cleaned.split(';');
      for (const part of parts) {
        const eqIdx = part.indexOf('=');
        if (eqIdx <= 0) continue;
        const name = part.slice(0, eqIdx).trim();
        const val = part.slice(eqIdx + 1).trim();
        if (AUTH_COOKIE_NAMES.includes(name) && val) {
          result[name] = val;
        }
      }
      return result;
    },

    buildCookieHeader(cookieMap) {
      return Object.entries(cookieMap)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    },
  };

  const SpeedUtils = {
    MIN: 0.1,
    MAX: 16.0,

    clamp(rate) {
      const n = Number(rate);
      if (!Number.isFinite(n)) return 1.0;
      const clamped = Math.min(this.MAX, Math.max(this.MIN, n));
      return Math.round(clamped * 100) / 100;
    },

    format(rate) {
      const r = this.clamp(rate);
      if (Number.isInteger(r)) return `${r.toFixed(1)}x`;
      const s = r.toFixed(2).replace(/0$/, '');
      return `${s}x`;
    },

    normalizePresets(list) {
      const set = new Set();
      if (Array.isArray(list)) {
        for (const item of list) {
          const val = this.clamp(item);
          if (val >= this.MIN && val <= this.MAX) set.add(val);
        }
      }
      if (!set.has(1.0)) set.add(1.0);
      return Array.from(set).sort((a, b) => a - b);
    },
  };

  const HotkeyUtils = {
    MODIFIER_CODES: new Set([
      'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
      'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight',
    ]),

    ACTION_LABELS: {
      toggleDrawer: '打开/关闭面板',
      openAccounts: '快速切号面板',
      openDownload: '音视频下载页',
      togglePip: '切换画中画 (PiP)',
      speedUp: '提高倍速',
      speedDown: '降低倍速',
      speedToggle: '1.0x ↔ 自定义倍速',
      screenshot: '高清原画截图',
      sprint: '长按冲刺倍速',
      accountQuickSwitch: '秒切第 1~9 个账号',
    },

    normalizeCombo(raw) {
      if (!raw || typeof raw !== 'string') return '';
      const parts = raw.split('+').map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) return '';
      let ctrl = false, alt = false, shift = false, meta = false;
      let code = '';
      for (const p of parts) {
        const lower = p.toLowerCase();
        if (lower === 'ctrl' || lower === 'control') ctrl = true;
        else if (lower === 'alt' || lower === 'option') alt = true;
        else if (lower === 'shift') shift = true;
        else if (lower === 'meta' || lower === 'cmd' || lower === 'command') meta = true;
        else code = p;
      }
      if (!code || this.MODIFIER_CODES.has(code)) return '';
      const out = [];
      if (ctrl) out.push('Ctrl');
      if (alt) out.push('Alt');
      if (shift) out.push('Shift');
      if (meta) out.push('Meta');
      out.push(code);
      return out.join('+');
    },

    fromKeyboardEvent(e) {
      if (!e || !e.code || this.MODIFIER_CODES.has(e.code)) return '';
      const out = [];
      if (e.ctrlKey) out.push('Ctrl');
      if (e.altKey) out.push('Alt');
      if (e.shiftKey) out.push('Shift');
      if (e.metaKey) out.push('Meta');
      out.push(e.code);
      return out.join('+');
    },

    matches(e, combo) {
      const norm = this.normalizeCombo(combo);
      if (!norm || !e || !e.code) return false;
      const parts = norm.split('+');
      const code = parts[parts.length - 1];
      const needCtrl = parts.includes('Ctrl');
      const needAlt = parts.includes('Alt');
      const needShift = parts.includes('Shift');
      const needMeta = parts.includes('Meta');
      return (
        e.code === code &&
        Boolean(e.ctrlKey) === needCtrl &&
        Boolean(e.altKey) === needAlt &&
        Boolean(e.shiftKey) === needShift &&
        Boolean(e.metaKey) === needMeta
      );
    },

    formatLabel(combo) {
      const norm = this.normalizeCombo(combo);
      if (!norm) return '未绑定';
      const keyMap = {
        Backquote: '`',
        ArrowRight: '→',
        ArrowLeft: '←',
        ArrowUp: '↑',
        ArrowDown: '↓',
        BracketLeft: '[',
        BracketRight: ']',
        Space: 'Space',
        Minus: '-',
        Equal: '=',
        Slash: '/',
        Backslash: '\\',
        Comma: ',',
        Period: '.',
        Semicolon: ';',
        Quote: "'",
      };
      return norm.split('+').map((p) => {
        if (keyMap[p]) return keyMap[p];
        if (p.startsWith('Key')) return p.slice(3);
        if (p.startsWith('Digit')) return p.slice(5);
        return p;
      }).join('+');
    },

    detectConflicts(hotkeys = {}, sprintKey = '') {
      const map = new Map();
      const add = (raw, action) => {
        const norm = this.normalizeCombo(raw);
        if (!norm) return;
        if (!map.has(norm)) map.set(norm, []);
        map.get(norm).push(action);
      };
      for (const [action, combo] of Object.entries(hotkeys || {})) {
        add(combo, action);
      }
      if (sprintKey) add(sprintKey, 'sprint');
      for (let i = 1; i <= 9; i++) {
        const reserved = `Alt+Digit${i}`;
        if (map.has(reserved)) map.get(reserved).push('accountQuickSwitch');
      }
      const conflicts = [];
      for (const [combo, actions] of map.entries()) {
        if (actions.length >= 2) {
          conflicts.push({ combo, actions });
        }
      }
      return conflicts;
    },
  };

  const UrlCleaner = {
    clean(rawUrl, appendSeconds = null) {
      try {
        const u = new URL(rawUrl);
        for (const key of Array.from(u.searchParams.keys())) {
          if (TRACKING_QUERY_PARAMS.has(key) || key.startsWith('utm_')) {
            u.searchParams.delete(key);
          }
        }
        if (appendSeconds !== null && Number.isFinite(appendSeconds) && appendSeconds >= 1) {
          u.searchParams.set('t', String(Math.floor(appendSeconds)));
        }
        return u.toString();
      } catch {
        return rawUrl;
      }
    },

    getVideoKey(loc = window.location) {
      const path = loc.pathname || '';
      const bvMatch = path.match(/\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
      if (bvMatch) {
        const p = new URLSearchParams(loc.search).get('p');
        return p && p !== '1' ? `${bvMatch[1]}_p${p}` : bvMatch[1];
      }
      const epMatch = path.match(/\/bangumi\/play\/((?:ep|ss)\d+)/i);
      if (epMatch) return epMatch[1];
      const cheeseMatch = path.match(/\/cheese\/play\/((?:ep|ss)\d+)/i);
      if (cheeseMatch) return `cheese_${cheeseMatch[1]}`;
      return path;
    },
  };

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeFilename(name) {
    return String(name || 'bilibili_shot')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .trim()
      .slice(0, 80);
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    // 检查 Shadow DOM 内激活元素
    if (el.shadowRoot && el.shadowRoot.activeElement) {
      return isEditableTarget(el.shadowRoot.activeElement);
    }
    return false;
  }

  // ============================================================================
  // 3.5 纯 JS RFC-1321 MD5 + B 站 WBI 签名引擎 (供高清音视频流解析)
  // ============================================================================
  const WbiSigner = (function () {
    const MIXIN_KEY_ENC_TAB = [
      46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
      33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
      61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62,
      11, 36, 20, 34, 44, 52,
    ];

    const MD5_S = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const MD5_K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) {
      MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
    }

    function md5(str) {
      const msg = new TextEncoder().encode(String(str));
      const bitLen = msg.length * 8;
      const padLen = ((56 - ((msg.length + 1) % 64)) + 64) % 64;
      const buf = new Uint8Array(msg.length + 1 + padLen + 8);
      buf.set(msg, 0);
      buf[msg.length] = 0x80;
      const view = new DataView(buf.buffer);
      view.setUint32(buf.length - 8, bitLen >>> 0, true);
      view.setUint32(buf.length - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

      let a0 = 0x67452301 >>> 0;
      let b0 = 0xefcdab89 >>> 0;
      let c0 = 0x98badcfe >>> 0;
      let d0 = 0x10325476 >>> 0;
      const M = new Uint32Array(16);

      for (let off = 0; off < buf.length; off += 64) {
        for (let j = 0; j < 16; j++) {
          M[j] = view.getUint32(off + j * 4, true);
        }
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
          let F = 0, g = 0;
          if (i < 16) {
            F = (B & C) | (~B & D);
            g = i;
          } else if (i < 32) {
            F = (D & B) | (~D & C);
            g = (5 * i + 1) & 15;
          } else if (i < 48) {
            F = B ^ C ^ D;
            g = (3 * i + 5) & 15;
          } else {
            F = C ^ (B | ~D);
            g = (7 * i) & 15;
          }
          const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
          const rot = ((sum << MD5_S[i]) | (sum >>> (32 - MD5_S[i]))) >>> 0;
          A = D;
          D = C;
          C = B;
          B = (B + rot) >>> 0;
        }
        a0 = (a0 + A) >>> 0;
        b0 = (b0 + B) >>> 0;
        c0 = (c0 + C) >>> 0;
        d0 = (d0 + D) >>> 0;
      }

      const out = new Uint8Array(16);
      const ov = new DataView(out.buffer);
      ov.setUint32(0, a0, true);
      ov.setUint32(4, b0, true);
      ov.setUint32(8, c0, true);
      ov.setUint32(12, d0, true);
      return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    function getMixinKey(orig) {
      let s = '';
      for (const idx of MIXIN_KEY_ENC_TAB) {
        s += orig[idx] || '';
      }
      return s.slice(0, 32);
    }

    function signParams(params, imgKey, subKey, customWts = null) {
      const mixinKey = getMixinKey(imgKey + subKey);
      const wts = customWts !== null ? Number(customWts) : Math.round(Date.now() / 1000);
      const merged = Object.assign({}, params, { wts });
      const keys = Object.keys(merged).sort();
      const parts = [];
      for (const k of keys) {
        const raw = merged[k];
        if (raw === undefined || raw === null) continue;
        const cleanVal = String(raw).replace(/[!'()*]/g, '');
        parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(cleanVal)}`);
      }
      const query = parts.join('&');
      const wRid = md5(query + mixinKey);
      return `${query}&w_rid=${wRid}`;
    }

    return { md5, getMixinKey, signParams };
  })();

  // ============================================================================
  // 3.6 纯 JS ISO-BMFF (fMP4) 音视频本地无损合并引擎
  //     直接将 B 站 DASH 视频 .m4s + 音频 .m4s 在浏览器内无损封装为单文件 .mp4
  // ============================================================================
  const Fmp4Muxer = (function buildFmp4Muxer() {
    function readU32(u8, off) {
      return (
        ((u8[off] << 24) | (u8[off + 1] << 16) | (u8[off + 2] << 8) | u8[off + 3]) >>> 0
      );
    }

    function writeU32(u8, off, val) {
      u8[off] = (val >>> 24) & 0xff;
      u8[off + 1] = (val >>> 16) & 0xff;
      u8[off + 2] = (val >>> 8) & 0xff;
      u8[off + 3] = val & 0xff;
    }

    function readU64AsNumber(u8, off) {
      const hi = readU32(u8, off);
      const lo = readU32(u8, off + 4);
      return hi * 4294967296 + lo;
    }

    function writeU64FromNumber(u8, off, val) {
      const hi = Math.floor(val / 4294967296) >>> 0;
      const lo = (val >>> 0);
      writeU32(u8, off, hi);
      writeU32(u8, off + 4, lo);
    }

    function readType(u8, off) {
      return String.fromCharCode(u8[off], u8[off + 1], u8[off + 2], u8[off + 3]);
    }

    function parseBoxes(u8, start = 0, end = u8.length) {
      const boxes = [];
      let pos = start;
      while (pos + 8 <= end) {
        let size = readU32(u8, pos);
        const type = readType(u8, pos + 4);
        let headerLen = 8;
        if (size === 1) {
          if (pos + 16 > end) break;
          size = readU64AsNumber(u8, pos + 8);
          headerLen = 16;
        } else if (size === 0) {
          size = end - pos;
        }
        if (size < headerLen || pos + size > end) break;
        boxes.push({
          type,
          start: pos,
          end: pos + size,
          headerLen,
          size,
          dataStart: pos + headerLen,
        });
        pos += size;
      }
      return boxes;
    }

    function concatBytes(chunks) {
      let total = 0;
      for (const c of chunks) total += c.length;
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
      }
      return out;
    }

    function wrapBox(type, payloadChunks) {
      let payloadLen = 0;
      for (const c of payloadChunks) payloadLen += c.length;
      const total = 8 + payloadLen;
      const out = new Uint8Array(total);
      writeU32(out, 0, total);
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      let off = 8;
      for (const c of payloadChunks) {
        out.set(c, off);
        off += c.length;
      }
      return out;
    }

    function buildFtyp() {
      const brands = ['isom', 'iso5', 'iso6', 'mp41', 'dash'];
      const payload = new Uint8Array(8 + brands.length * 4);
      // major_brand = 'isom', minor_version = 512
      for (let i = 0; i < 4; i++) payload[i] = 'isom'.charCodeAt(i);
      writeU32(payload, 4, 512);
      let off = 8;
      for (const b of brands) {
        for (let i = 0; i < 4; i++) payload[off + i] = b.charCodeAt(i);
        off += 4;
      }
      return wrapBox('ftyp', [payload]);
    }

    function patchTkhdTrackId(trakBytes, newTrackId) {
      const copy = new Uint8Array(trakBytes);
      const children = parseBoxes(copy, 8, copy.length);
      const tkhd = children.find((b) => b.type === 'tkhd');
      if (tkhd) {
        const ver = copy[tkhd.dataStart];
        const trackIdOff = tkhd.dataStart + (ver === 1 ? 20 : 12);
        if (trackIdOff + 4 <= tkhd.end) {
          writeU32(copy, trackIdOff, newTrackId);
        }
      }
      return copy;
    }

    function getMdhdTimescale(trakBytes) {
      const children = parseBoxes(trakBytes, 8, trakBytes.length);
      const mdia = children.find((b) => b.type === 'mdia');
      if (!mdia) return 1000;
      const mdiaChildren = parseBoxes(trakBytes, mdia.dataStart, mdia.end);
      const mdhd = mdiaChildren.find((b) => b.type === 'mdhd');
      if (!mdhd) return 1000;
      const ver = trakBytes[mdhd.dataStart];
      const tsOff = mdhd.dataStart + (ver === 1 ? 20 : 12);
      return readU32(trakBytes, tsOff) || 1000;
    }

    function extractPatchedTrex(mvexBytes, newTrackId) {
      if (!mvexBytes) {
        // 构造默认 trex (version=0, flags=0, trackId, sampleDescIdx=1, dur=0, size=0, flags=0)
        const p = new Uint8Array(24);
        writeU32(p, 4, newTrackId);
        writeU32(p, 8, 1);
        return wrapBox('trex', [p]);
      }
      const children = parseBoxes(mvexBytes, 8, mvexBytes.length);
      const trex = children.find((b) => b.type === 'trex');
      if (!trex) {
        const p = new Uint8Array(24);
        writeU32(p, 4, newTrackId);
        writeU32(p, 8, 1);
        return wrapBox('trex', [p]);
      }
      const copy = mvexBytes.slice(trex.start, trex.end);
      writeU32(copy, 8 + 4, newTrackId);
      return copy;
    }

    function buildMergedMvhd(vMvhdBytes, aMvhdBytes) {
      const copy = new Uint8Array(vMvhdBytes);
      const vVer = copy[8];
      const vTsOff = 8 + (vVer === 1 ? 20 : 12);
      const vDurOff = vTsOff + 4;
      const vTs = readU32(copy, vTsOff) || 1000;
      const vDur = vVer === 1 ? readU64AsNumber(copy, vDurOff) : readU32(copy, vDurOff);

      let maxDur = vDur;
      if (aMvhdBytes && aMvhdBytes.length >= 32) {
        const aVer = aMvhdBytes[8];
        const aTsOff = 8 + (aVer === 1 ? 20 : 12);
        const aDurOff = aTsOff + 4;
        const aTs = readU32(aMvhdBytes, aTsOff) || 1000;
        const aDur = aVer === 1 ? readU64AsNumber(aMvhdBytes, aDurOff) : readU32(aMvhdBytes, aDurOff);
        const aDurInV = Math.round((aDur / aTs) * vTs);
        if (aDurInV > maxDur) maxDur = aDurInV;
      }

      if (vVer === 1) {
        writeU64FromNumber(copy, vDurOff, maxDur);
      } else {
        writeU32(copy, vDurOff, Math.min(0xffffffff, maxDur));
      }
      // mvhd 最后 4 字节为 next_track_ID -> 设为 3 (1=video, 2=audio)
      writeU32(copy, copy.length - 4, 3);
      return copy;
    }

    function parseStreamParts(rawBuf) {
      const u8 = rawBuf instanceof Uint8Array ? rawBuf : new Uint8Array(rawBuf);
      const topBoxes = parseBoxes(u8, 0, u8.length);
      const moovBox = topBoxes.find((b) => b.type === 'moov');
      if (!moovBox) {
        throw new Error('媒体流缺少 moov 头部，无法本地封装');
      }
      const moovChildren = parseBoxes(u8, moovBox.dataStart, moovBox.end);
      const mvhdBox = moovChildren.find((b) => b.type === 'mvhd');
      const trakBox = moovChildren.find((b) => b.type === 'trak');
      const mvexBox = moovChildren.find((b) => b.type === 'mvex');
      if (!mvhdBox || !trakBox) {
        throw new Error('媒体流 moov 结构不完整');
      }

      const mvhdBytes = u8.slice(mvhdBox.start, mvhdBox.end);
      const trakBytes = u8.slice(trakBox.start, trakBox.end);
      const mvexBytes = mvexBox ? u8.slice(mvexBox.start, mvexBox.end) : null;
      const timescale = getMdhdTimescale(trakBytes);

      const fragments = [];
      for (let i = 0; i < topBoxes.length; i++) {
        if (topBoxes[i].type === 'moof' && i + 1 < topBoxes.length && topBoxes[i + 1].type === 'mdat') {
          const moofBox = topBoxes[i];
          const mdatBox = topBoxes[i + 1];
          // mdat 只读不改，使用 subarray 零拷贝视图，大幅降低大视频合并峰值内存。
          fragments.push({
            moof: u8.slice(moofBox.start, moofBox.end),
            mdat: u8.subarray(mdatBox.start, mdatBox.end),
          });
          i++;
        }
      }
      if (fragments.length === 0) {
        throw new Error('媒体流不是分段 fMP4 格式（缺少 moof/mdat）');
      }
      return { mvhdBytes, trakBytes, mvexBytes, timescale, fragments };
    }

    function inspectAndPatchMoof(moofBytes, newTrackId, timescale, fallbackOrder) {
      const copy = new Uint8Array(moofBytes);
      const children = parseBoxes(copy, 8, copy.length);
      let mfhdSeqOff = -1;
      let baseDataOffsetPos = -1;
      let timeSec = fallbackOrder * 0.001;

      const mfhd = children.find((b) => b.type === 'mfhd');
      if (mfhd && mfhd.dataStart + 8 <= mfhd.end) {
        mfhdSeqOff = mfhd.dataStart + 4;
      }

      const traf = children.find((b) => b.type === 'traf');
      if (traf) {
        const trafChildren = parseBoxes(copy, traf.dataStart, traf.end);
        const tfhd = trafChildren.find((b) => b.type === 'tfhd');
        if (tfhd && tfhd.dataStart + 8 <= tfhd.end) {
          const flags =
            ((copy[tfhd.dataStart + 1] << 16) |
              (copy[tfhd.dataStart + 2] << 8) |
              copy[tfhd.dataStart + 3]) >>>
            0;
          writeU32(copy, tfhd.dataStart + 4, newTrackId);
          // 若存在 base-data-offset-present (0x000001)，记录其 64-bit 偏移以便最终定位回填
          if ((flags & 0x000001) !== 0 && tfhd.dataStart + 16 <= tfhd.end) {
            baseDataOffsetPos = tfhd.dataStart + 8;
          }
        }

        const tfdt = trafChildren.find((b) => b.type === 'tfdt');
        if (tfdt && tfdt.dataStart + 8 <= tfdt.end) {
          const ver = copy[tfdt.dataStart];
          const decodeTime =
            ver === 1 && tfdt.dataStart + 12 <= tfdt.end
              ? readU64AsNumber(copy, tfdt.dataStart + 4)
              : readU32(copy, tfdt.dataStart + 4);
          timeSec = decodeTime / (timescale || 1000);
        }
      }

      return { moof: copy, mfhdSeqOff, baseDataOffsetPos, timeSec };
    }

    function checkAbort(signal) {
      if (signal?.aborted) throw new Error('__ABORTED__');
    }

    function buildHeaderAndFrags(videoBuf, audioBuf) {
      const v = parseStreamParts(videoBuf);
      const a = parseStreamParts(audioBuf);

      const ftyp = buildFtyp();
      const mergedMvhd = buildMergedMvhd(v.mvhdBytes, a.mvhdBytes);
      const vTrak = patchTkhdTrackId(v.trakBytes, 1);
      const aTrak = patchTkhdTrackId(a.trakBytes, 2);
      const vTrex = extractPatchedTrex(v.mvexBytes, 1);
      const aTrex = extractPatchedTrex(a.mvexBytes, 2);
      const mergedMvex = wrapBox('mvex', [vTrex, aTrex]);
      const mergedMoov = wrapBox('moov', [mergedMvhd, vTrak, aTrak, mergedMvex]);
      return { v, a, ftyp, mergedMoov };
    }

    function muxToChunks(videoBuf, audioBuf, signal = null) {
      checkAbort(signal);
      const { v, a, ftyp, mergedMoov } = buildHeaderAndFrags(videoBuf, audioBuf);
      checkAbort(signal);

      const allFrags = [];
      v.fragments.forEach((f, idx) => {
        const patched = inspectAndPatchMoof(f.moof, 1, v.timescale, idx);
        allFrags.push({ ...patched, mdat: f.mdat, trackOrder: 0, origIdx: idx });
      });
      a.fragments.forEach((f, idx) => {
        const patched = inspectAndPatchMoof(f.moof, 2, a.timescale, idx);
        allFrags.push({ ...patched, mdat: f.mdat, trackOrder: 1, origIdx: idx });
      });

      // 按解码时间戳交织排列视频与音频分片，确保播放器流畅寻址与零卡顿
      allFrags.sort((x, y) => {
        if (Math.abs(x.timeSec - y.timeSec) > 0.0001) return x.timeSec - y.timeSec;
        if (x.trackOrder !== y.trackOrder) return x.trackOrder - y.trackOrder;
        return x.origIdx - y.origIdx;
      });

      const chunks = [ftyp, mergedMoov];
      let cursor = ftyp.length + mergedMoov.length;
      let seq = 1;
      for (const frag of allFrags) {
        if ((seq & 63) === 0) checkAbort(signal);
        if (frag.mfhdSeqOff >= 0) {
          writeU32(frag.moof, frag.mfhdSeqOff, seq++);
        }
        if (frag.baseDataOffsetPos >= 0) {
          writeU64FromNumber(frag.moof, frag.baseDataOffsetPos, cursor);
        }
        chunks.push(frag.moof, frag.mdat);
        cursor += frag.moof.length + frag.mdat.length;
      }

      return { chunks, totalBytes: cursor };
    }

    async function muxAsync(videoBuf, audioBuf, { signal = null, onProgress = null } = {}) {
      const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0));
      checkAbort(signal);
      const { v, a, ftyp, mergedMoov } = buildHeaderAndFrags(videoBuf, audioBuf);
      await yieldFrame();
      checkAbort(signal);

      const totalCount = v.fragments.length + a.fragments.length;
      const allFrags = [];
      let done = 0;

      for (let idx = 0; idx < v.fragments.length; idx++) {
        if ((idx & 63) === 0) {
          checkAbort(signal);
          if (idx > 0) await yieldFrame();
        }
        const f = v.fragments[idx];
        allFrags.push({ ...inspectAndPatchMoof(f.moof, 1, v.timescale, idx), mdat: f.mdat, trackOrder: 0, origIdx: idx });
        done++;
        if (onProgress && (done & 63) === 0) onProgress(Math.round((done / totalCount) * 60));
      }
      for (let idx = 0; idx < a.fragments.length; idx++) {
        if ((idx & 63) === 0) {
          checkAbort(signal);
          if (idx > 0) await yieldFrame();
        }
        const f = a.fragments[idx];
        allFrags.push({ ...inspectAndPatchMoof(f.moof, 2, a.timescale, idx), mdat: f.mdat, trackOrder: 1, origIdx: idx });
        done++;
        if (onProgress && (done & 63) === 0) onProgress(Math.round((done / totalCount) * 60));
      }

      checkAbort(signal);
      allFrags.sort((x, y) => {
        if (Math.abs(x.timeSec - y.timeSec) > 0.0001) return x.timeSec - y.timeSec;
        if (x.trackOrder !== y.trackOrder) return x.trackOrder - y.trackOrder;
        return x.origIdx - y.origIdx;
      });

      const chunks = [ftyp, mergedMoov];
      let cursor = ftyp.length + mergedMoov.length;
      let seq = 1;
      for (let i = 0; i < allFrags.length; i++) {
        if ((i & 127) === 0) {
          checkAbort(signal);
          if (i > 0) {
            onProgress?.(60 + Math.round((i / allFrags.length) * 40));
            await yieldFrame();
          }
        }
        const frag = allFrags[i];
        if (frag.mfhdSeqOff >= 0) writeU32(frag.moof, frag.mfhdSeqOff, seq++);
        if (frag.baseDataOffsetPos >= 0) writeU64FromNumber(frag.moof, frag.baseDataOffsetPos, cursor);
        chunks.push(frag.moof, frag.mdat);
        cursor += frag.moof.length + frag.mdat.length;
      }

      checkAbort(signal);
      onProgress?.(100);
      return { chunks, totalBytes: cursor };
    }

    function mux(videoBuf, audioBuf) {
      const { chunks } = muxToChunks(videoBuf, audioBuf);
      return concatBytes(chunks);
    }

    function toOwnedArrayBuffer(input) {
      if (input instanceof ArrayBuffer) return input;
      if (ArrayBuffer.isView(input)) {
        if (input.byteOffset === 0 && input.byteLength === input.buffer.byteLength) {
          return input.buffer;
        }
        return input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
      }
      throw new Error('无效的音视频缓冲区');
    }

    async function muxInWorker(videoBuf, audioBuf, { signal = null, onProgress = null } = {}) {
      checkAbort(signal);
      const WorkerCtor = globalThis.Worker;
      const BlobCtor = globalThis.Blob;
      const UrlApi = globalThis.URL;
      if (typeof WorkerCtor !== 'function' || typeof BlobCtor !== 'function' || typeof UrlApi?.createObjectURL !== 'function') {
        const res = await muxAsync(videoBuf, audioBuf, { signal, onProgress });
        return { ...res, usedWorker: false };
      }

      const workerCode = `
        const Fmp4Muxer = (${buildFmp4Muxer.toString()})();
        self.onmessage = async (ev) => {
          const msg = ev.data;
          if (!msg || msg.type !== 'mux') return;
          try {
            const vBuf = msg.videoBuf;
            const aBuf = msg.audioBuf;
            const { chunks, totalBytes } = await Fmp4Muxer.muxAsync(vBuf, aBuf, {
              onProgress: (p) => self.postMessage({ type: 'progress', percent: p }),
            });
            const rawBuffers = new Set();
            const descriptors = chunks.map((c) => {
              if (c.buffer === vBuf) return { k: 'v', o: c.byteOffset, l: c.byteLength };
              if (c.buffer === aBuf) return { k: 'a', o: c.byteOffset, l: c.byteLength };
              const copy = (c.byteOffset === 0 && c.byteLength === c.buffer.byteLength)
                ? c
                : c.slice();
              rawBuffers.add(copy.buffer);
              return { k: 'r', d: copy };
            });
            self.postMessage(
              { type: 'done', videoBuf: vBuf, audioBuf: aBuf, descriptors, totalBytes },
              [vBuf, aBuf, ...rawBuffers]
            );
          } catch (err) {
            self.postMessage({ type: 'error', message: err?.message || String(err) });
          }
        };
        self.postMessage({ type: 'ready' });
      `;

      let blobUrl = '';
      let worker = null;
      const cleanup = () => {
        if (worker) {
          try { worker.terminate(); } catch {}
          worker = null;
        }
        if (blobUrl) {
          try { UrlApi.revokeObjectURL(blobUrl); } catch {}
          blobUrl = '';
        }
      };

      try {
        blobUrl = UrlApi.createObjectURL(new BlobCtor([workerCode], { type: 'application/javascript' }));
        worker = new WorkerCtor(blobUrl);
      } catch {
        cleanup();
        const res = await muxAsync(videoBuf, audioBuf, { signal, onProgress });
        return { ...res, usedWorker: false };
      }

      // CSP 安全握手：在 transfer 转移缓冲区前先确认 Worker 能正常启动
      const ready = await new Promise((resolve) => {
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          worker?.removeEventListener?.('message', onReadyMsg);
          worker?.removeEventListener?.('error', onReadyErr);
          signal?.removeEventListener?.('abort', onEarlyAbort);
          resolve(ok);
        };
        const onReadyMsg = (ev) => {
          if (ev.data?.type === 'ready') finish(true);
        };
        const onReadyErr = () => finish(false);
        const onEarlyAbort = () => finish('aborted');
        const timer = setTimeout(() => finish(false), 800);
        worker.addEventListener('message', onReadyMsg);
        worker.addEventListener('error', onReadyErr);
        signal?.addEventListener?.('abort', onEarlyAbort, { once: true });
      });

      if (ready === 'aborted' || signal?.aborted) {
        cleanup();
        throw new Error('__ABORTED__');
      }
      if (!ready) {
        cleanup();
        const res = await muxAsync(videoBuf, audioBuf, { signal, onProgress });
        return { ...res, usedWorker: false };
      }

      return new Promise((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('__ABORTED__'));
        };
        signal?.addEventListener?.('abort', onAbort, { once: true });

        worker.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || settled) return;
          if (msg.type === 'progress') {
            onProgress?.(msg.percent);
            return;
          }
          if (msg.type === 'done') {
            settled = true;
            signal?.removeEventListener?.('abort', onAbort);
            const chunks = msg.descriptors.map((desc) => {
              if (desc.k === 'v') return new Uint8Array(msg.videoBuf, desc.o, desc.l);
              if (desc.k === 'a') return new Uint8Array(msg.audioBuf, desc.o, desc.l);
              return desc.d;
            });
            cleanup();
            onProgress?.(100);
            resolve({ chunks, totalBytes: msg.totalBytes, usedWorker: true });
            return;
          }
          if (msg.type === 'error') {
            settled = true;
            signal?.removeEventListener?.('abort', onAbort);
            cleanup();
            reject(new Error(msg.message || '后台合并失败'));
          }
        };

        worker.onerror = (err) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener?.('abort', onAbort);
          cleanup();
          reject(new Error(err?.message || 'Worker 运行异常'));
        };

        const vTransfer = toOwnedArrayBuffer(videoBuf);
        const aTransfer = toOwnedArrayBuffer(audioBuf);
        worker.postMessage({ type: 'mux', videoBuf: vTransfer, audioBuf: aTransfer }, [vTransfer, aTransfer]);
      });
    }

    return { mux, muxToChunks, muxAsync, muxInWorker, parseBoxes };
  })();

  // ============================================================================
  // 4. 存储管理 (GM Storage + 跨标签页监听)
  // ============================================================================
  const Store = {
    getSettings() {
      const saved = GM_getValue(STORAGE_KEYS.SETTINGS, {});
      const merged = Object.assign({}, DEFAULT_SETTINGS, saved || {});
      merged.speedPresets = SpeedUtils.normalizePresets(merged.speedPresets);
      merged.currentSpeed = SpeedUtils.clamp(merged.currentSpeed);
      merged.lastCustomSpeed = SpeedUtils.clamp(merged.lastCustomSpeed);
      merged.sprintSpeed = SpeedUtils.clamp(merged.sprintSpeed);
      merged.glassDisabledHosts = Array.isArray(merged.glassDisabledHosts)
        ? [...new Set(merged.glassDisabledHosts.map((h) => String(h || '').trim()).filter(Boolean))]
        : [];
      merged.hotkeys = Object.assign(
        {},
        DEFAULT_HOTKEYS,
        saved && typeof saved.hotkeys === 'object' && !Array.isArray(saved.hotkeys) ? saved.hotkeys : {}
      );
      merged.filterKeywords = Array.isArray(merged.filterKeywords)
        ? merged.filterKeywords.map((k) => String(k || '').trim()).filter(Boolean)
        : [];
      if (!['minimal', 'balanced', 'rich'].includes(merged.glassPerfTier)) {
        merged.glassPerfTier = DEFAULT_SETTINGS.glassPerfTier;
      }
      for (const key of ['glassNightStart', 'glassNightEnd']) {
        if (typeof merged[key] !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(merged[key])) {
          merged[key] = DEFAULT_SETTINGS[key];
        }
      }
      if (typeof merged.hidePillFullscreen !== 'boolean') merged.hidePillFullscreen = DEFAULT_SETTINGS.hidePillFullscreen;
      return merged;
    },

    saveSettings(patch) {
      const next = Object.assign(this.getSettings(), patch);
      next.speedPresets = SpeedUtils.normalizePresets(next.speedPresets);
      next.glassDisabledHosts = Array.isArray(next.glassDisabledHosts)
        ? [...new Set(next.glassDisabledHosts.map((h) => String(h || '').trim()).filter(Boolean))]
        : [];
      next.hotkeys = Object.assign(
        {},
        DEFAULT_HOTKEYS,
        next.hotkeys && typeof next.hotkeys === 'object' && !Array.isArray(next.hotkeys) ? next.hotkeys : {}
      );
      next.filterKeywords = Array.isArray(next.filterKeywords)
        ? next.filterKeywords.map((k) => String(k || '').trim()).filter(Boolean)
        : [];
      GM_setValue(STORAGE_KEYS.SETTINGS, next);
      return next;
    },

    getAccounts() {
      const list = GM_getValue(STORAGE_KEYS.ACCOUNTS, []);
      return Array.isArray(list) ? list : [];
    },

    saveAccounts(accounts) {
      GM_setValue(STORAGE_KEYS.ACCOUNTS, accounts);
    },

    getActiveUid() {
      return String(GM_getValue(STORAGE_KEYS.ACTIVE_UID, '') || '');
    },

    setActiveUid(uid) {
      GM_setValue(STORAGE_KEYS.ACTIVE_UID, String(uid || ''));
    },

    getVideoSpeed(videoKey) {
      const map = GM_getValue(STORAGE_KEYS.VIDEO_SPEEDS, {});
      return map && typeof map[videoKey] === 'number' ? SpeedUtils.clamp(map[videoKey]) : null;
    },

    setVideoSpeed(videoKey, speed) {
      const map = GM_getValue(STORAGE_KEYS.VIDEO_SPEEDS, {}) || {};
      map[videoKey] = SpeedUtils.clamp(speed);
      // 最多保留最近 300 条单视频倍速记忆
      const keys = Object.keys(map);
      if (keys.length > 300) {
        delete map[keys[0]];
      }
      GM_setValue(STORAGE_KEYS.VIDEO_SPEEDS, map);
    },

    getUploaderSpeed(mid) {
      if (!mid) return null;
      const map = GM_getValue(STORAGE_KEYS.UPLOADER_SPEEDS, {});
      return map && typeof map[String(mid)] === 'number' ? SpeedUtils.clamp(map[String(mid)]) : null;
    },

    setUploaderSpeed(mid, speed) {
      if (!mid) return;
      const key = String(mid);
      const map = GM_getValue(STORAGE_KEYS.UPLOADER_SPEEDS, {}) || {};
      delete map[key];
      map[key] = SpeedUtils.clamp(speed);
      const keys = Object.keys(map);
      if (keys.length > 300) {
        delete map[keys[0]];
      }
      GM_setValue(STORAGE_KEYS.UPLOADER_SPEEDS, map);
    },

    getDiscoveryPrefs() {
      const saved = GM_getValue(STORAGE_KEYS.DISCOVERY_PREFS, null);
      return {
        customTopics: Array.isArray(saved?.customTopics) ? saved.customTopics : [],
        likedCategories: Array.isArray(saved?.likedCategories) ? saved.likedCategories : [],
        dislikedCategories: Array.isArray(saved?.dislikedCategories) ? saved.dislikedCategories : [],
        recentTopics: Array.isArray(saved?.recentTopics) ? saved.recentTopics : [],
      };
    },

    saveDiscoveryPrefs(prefs) {
      GM_setValue(STORAGE_KEYS.DISCOVERY_PREFS, prefs);
    },

    // 导出非敏感配置（绝不包含账号 Cookie / SESSDATA）
    exportAllConfig() {
      return {
        app: APP_NAME,
        version: '1.8.0',
        exportedAt: new Date().toISOString(),
        settings: this.getSettings(),
        videoSpeeds: GM_getValue(STORAGE_KEYS.VIDEO_SPEEDS, {}) || {},
        uploaderSpeeds: GM_getValue(STORAGE_KEYS.UPLOADER_SPEEDS, {}) || {},
        bookmarks: GM_getValue(STORAGE_KEYS.BOOKMARKS, {}) || {},
        discoveryPrefs: this.getDiscoveryPrefs(),
      };
    },

    importAllConfig(jsonText) {
      let data = null;
      try {
        data = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
      } catch (err) {
        return { ok: false, error: `JSON 解析失败：${err.message}` };
      }
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return { ok: false, error: '配置格式无效，必须为 JSON 对象' };
      }
      const imported = [];
      if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
        const safePatch = {};
        for (const k of Object.keys(DEFAULT_SETTINGS)) {
          if (k in data.settings) safePatch[k] = data.settings[k];
        }
        this.saveSettings(safePatch);
        imported.push('偏好设置');
      }
      if (data.videoSpeeds && typeof data.videoSpeeds === 'object' && !Array.isArray(data.videoSpeeds)) {
        const merged = { ...(GM_getValue(STORAGE_KEYS.VIDEO_SPEEDS, {}) || {}) };
        for (const [k, v] of Object.entries(data.videoSpeeds)) {
          if (Number.isFinite(Number(v))) merged[k] = SpeedUtils.clamp(v);
        }
        GM_setValue(STORAGE_KEYS.VIDEO_SPEEDS, merged);
        imported.push('视频倍速');
      }
      if (data.uploaderSpeeds && typeof data.uploaderSpeeds === 'object' && !Array.isArray(data.uploaderSpeeds)) {
        const merged = { ...(GM_getValue(STORAGE_KEYS.UPLOADER_SPEEDS, {}) || {}) };
        for (const [k, v] of Object.entries(data.uploaderSpeeds)) {
          if (Number.isFinite(Number(v))) merged[k] = SpeedUtils.clamp(v);
        }
        GM_setValue(STORAGE_KEYS.UPLOADER_SPEEDS, merged);
        imported.push('UP主倍速');
      }
      if (data.bookmarks && typeof data.bookmarks === 'object' && !Array.isArray(data.bookmarks)) {
        const merged = { ...(GM_getValue(STORAGE_KEYS.BOOKMARKS, {}) || {}) };
        for (const [k, list] of Object.entries(data.bookmarks)) {
          if (Array.isArray(list)) merged[k] = list;
        }
        GM_setValue(STORAGE_KEYS.BOOKMARKS, merged);
        imported.push('时间书签');
      }
      if (data.discoveryPrefs && typeof data.discoveryPrefs === 'object' && !Array.isArray(data.discoveryPrefs)) {
        const d = data.discoveryPrefs;
        this.saveDiscoveryPrefs({
          customTopics: Array.isArray(d.customTopics) ? d.customTopics : [],
          likedCategories: Array.isArray(d.likedCategories) ? d.likedCategories : [],
          dislikedCategories: Array.isArray(d.dislikedCategories) ? d.dislikedCategories : [],
          recentTopics: Array.isArray(d.recentTopics) ? d.recentTopics : [],
        });
        imported.push('探索偏好');
      }
      if (imported.length === 0) {
        return { ok: false, error: '未识别到可导入的配置字段（注意：此处不支持导入账号 Cookie）' };
      }
      return { ok: true, summary: imported.join('、') };
    },

    getBookmarks(videoKey) {
      const all = GM_getValue(STORAGE_KEYS.BOOKMARKS, {}) || {};
      return Array.isArray(all[videoKey]) ? all[videoKey] : [];
    },

    saveBookmarks(videoKey, list) {
      const all = GM_getValue(STORAGE_KEYS.BOOKMARKS, {}) || {};
      if (!list || list.length === 0) {
        delete all[videoKey];
      } else {
        all[videoKey] = list.sort((a, b) => a.time - b.time);
      }
      GM_setValue(STORAGE_KEYS.BOOKMARKS, all);
    },

    getUiPos() {
      return GM_getValue(STORAGE_KEYS.UI_POS, null);
    },

    saveUiPos(pos) {
      GM_setValue(STORAGE_KEYS.UI_POS, pos);
    },
  };

  // ============================================================================
  // 5. GM_cookie 读写桥 & 匿名网络请求桥 (兼容 Tampermonkey 5+ & ScriptCat)
  // ============================================================================
  const CookieBridge = {
    isSupported() {
      return Boolean(
        (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.list === 'function') ||
        (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.list === 'function')
      );
    },

    list(details) {
      return new Promise((resolve, reject) => {
        if (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.list === 'function') {
          GM.cookie.list(details).then(resolve).catch(reject);
          return;
        }
        if (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.list === 'function') {
          GM_cookie.list(details, (cookies, err) => {
            if (err) reject(new Error(String(err)));
            else resolve(cookies || []);
          });
          return;
        }
        reject(new Error('当前油猴管理器不支持 GM_cookie API，请使用 Tampermonkey 5.0+ 或 ScriptCat'));
      });
    },

    set(details) {
      return new Promise((resolve, reject) => {
        if (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.set === 'function') {
          GM.cookie.set(details).then(resolve).catch(reject);
          return;
        }
        if (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.set === 'function') {
          GM_cookie.set(details, (err) => {
            if (err) reject(new Error(String(err)));
            else resolve();
          });
          return;
        }
        reject(new Error('当前油猴管理器不支持 GM_cookie API'));
      });
    },

    remove(details) {
      return new Promise((resolve, reject) => {
        if (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.delete === 'function') {
          GM.cookie.delete(details).then(resolve).catch(reject);
          return;
        }
        if (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.delete === 'function') {
          GM_cookie.delete(details, (err) => {
            if (err) reject(new Error(String(err)));
            else resolve();
          });
          return;
        }
        reject(new Error('当前油猴管理器不支持 GM_cookie API'));
      });
    },

    async readCurrentAuthCookies() {
      const cookies = (await this.list({ domain: 'bilibili.com' })).filter((c) => AUTH_COOKIE_NAMES.includes(c.name));
      const map = {};
      const meta = {};
      for (const c of cookies) {
        // 优先选用 .bilibili.com 根域 Cookie，避免子域残留覆盖
        const isRootDomain = c.domain === '.bilibili.com' || c.domain === 'bilibili.com';
        if (!map[c.name] || isRootDomain) {
          map[c.name] = c.value;
          meta[c.name] = {
            domain: c.domain || '.bilibili.com',
            path: c.path || '/',
            secure: Boolean(c.secure),
            httpOnly: Boolean(c.httpOnly),
            expirationDate: c.expirationDate || Math.floor(Date.now() / 1000) + 180 * 86400,
          };
        }
      }
      return { cookies: map, meta, snapshot: cookies };
    },

    async clearAllAuthCookies() {
      const existing = await this.list({ domain: 'bilibili.com' });
      const targets = existing.filter((c) => AUTH_COOKIE_NAMES.includes(c.name));
      for (const c of targets) {
        const cleanDomain = (c.domain || 'www.bilibili.com').replace(/^\./, '');
        const url = `https://${cleanDomain}${c.path || '/'}`;
        try {
          await this.remove({ url, name: c.name });
        } catch {
          try {
            await this.remove({ name: c.name });
          } catch {
            // ignore individual deletion failure
          }
        }
      }
      // 同步清理非 HttpOnly 残留
      for (const name of AUTH_COOKIE_NAMES) {
        if (name === 'SESSDATA') continue;
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=.bilibili.com`;
      }

      const remaining = await this.list({ domain: 'bilibili.com' });
      if (remaining.some((c) => AUTH_COOKIE_NAMES.includes(c.name))) {
        throw new Error('未能清除旧登录凭证，请检查油猴 Cookie 权限');
      }
    },

    async restoreAuthCookies(snapshot) {
      // 回滚时保留同名 Cookie 的主机、路径、有效期，不能只写根域的合并值。
      const matches = (list) => list.length === snapshot.length && snapshot.every((old) =>
        list.some((c) => c.name === old.name && c.value === old.value &&
          c.domain === old.domain && c.path === old.path));
      if (matches((await this.readCurrentAuthCookies()).snapshot)) return;
      await this.clearAllAuthCookies();
      for (const c of snapshot) {
        const domain = c.domain || '.bilibili.com';
        const path = c.path || '/';
        const details = {
          url: 'https://' + domain.replace(/^\./, '') + path,
          name: c.name, value: c.value, path, secure: Boolean(c.secure), httpOnly: Boolean(c.httpOnly),
        };
        const hostOnly = c.hostOnly ?? !domain.startsWith('.');
        if (!hostOnly) details.domain = domain;
        if (!c.session && c.expirationDate) details.expirationDate = c.expirationDate;
        if (c.sameSite) details.sameSite = c.sameSite;
        // 即使某一项恢复失败，也继续恢复其余凭证，最后统一核对。
        try { await this.set(details); } catch {}
      }
      if (!matches((await this.readCurrentAuthCookies()).snapshot)) {
        throw new Error('原登录凭证未完整恢复');
      }
    },

    async writeAuthCookies(cookieMap, metaMap = {}) {
      // 先清除同名旧 Cookie，防止主机限定 Cookie 与 .bilibili.com 冲突
      await this.clearAllAuthCookies();
      const defaultExp = Math.floor(Date.now() / 1000) + 180 * 86400;

      for (const name of AUTH_COOKIE_NAMES) {
        const value = cookieMap[name];
        if (!value) continue;
        const m = metaMap[name] || {};
        const exp =
          m.expirationDate && m.expirationDate > Date.now() / 1000 + 3600
            ? Math.floor(m.expirationDate)
            : defaultExp;

        const details = {
          url: 'https://www.bilibili.com/',
          name,
          value: String(value),
          domain: '.bilibili.com',
          path: '/',
          secure: name === 'SESSDATA' ? Boolean(m.secure ?? true) : Boolean(m.secure ?? false),
          httpOnly: name === 'SESSDATA',
          expirationDate: exp,
        };
        await this.set(details);
      }
      const { cookies } = await this.readCurrentAuthCookies();
      if (AUTH_COOKIE_NAMES.some((name) => cookieMap[name] && cookies[name] !== String(cookieMap[name]))) {
        throw new Error('登录凭证写入不完整');
      }
    },
  };

  function gmRequest({ url, method = 'GET', anonymous = true, cookie = '', headers = {} }) {
    return new Promise((resolve, reject) => {
      const opts = {
        method,
        url,
        anonymous,
        headers: Object.assign(
          {
            Referer: 'https://www.bilibili.com/',
            Accept: 'application/json, text/plain, */*',
          },
          headers
        ),
        onload(res) {
          resolve(res);
        },
        onerror(err) {
          reject(new Error(err?.error || '网络请求失败'));
        },
        ontimeout() {
          reject(new Error('网络请求超时'));
        },
        timeout: 15000,
      };
      if (cookie) {
        opts.cookie = cookie;
      }
      GM_xmlhttpRequest(opts);
    });
  }

  function parseNavResponse(json) {
    const d = json?.data;
    if (json?.code === -101 || (json?.code === 0 && d?.isLogin === false)) {
      return { isLogin: false, status: 'expired' };
    }
    if (json?.code !== 0 || !d?.isLogin || !d.mid) {
      return { isLogin: false, status: 'unknown' };
    }
    return {
      isLogin: true,
      status: 'valid',
      uid: String(d.mid),
      uname: d.uname || `UID_${d.mid}`,
      face: (d.face || '').replace(/^http:/, 'https:'),
      level: d.level_info?.current_level ?? 0,
      vipStatus: Number(d.vipStatus || 0),
      vipLabel: d.vip?.label?.text || (d.vipStatus ? '大会员' : ''),
      money: typeof d.money === 'number' ? d.money : null,
    };
  }

  async function fetchNavWithCookies(cookieMap) {
    if (!cookieMap?.SESSDATA) return { isLogin: false, status: 'unknown' };
    const cookie = CookieParser.buildCookieHeader(cookieMap);
    // 不同脚本管理器支持的 Cookie 参数不同。两次都明确未登录才判为过期。
    let expired = true;
    for (const options of [{ cookie }, { headers: { Cookie: cookie } }]) {
      const res = await gmRequest({ url: 'https://api.bilibili.com/x/web-interface/nav', ...options });
      let nav;
      try {
        if (res.status && (res.status < 200 || res.status >= 300)) throw new Error('接口异常');
        nav = parseNavResponse(JSON.parse(res.responseText));
      } catch {
        nav = { isLogin: false, status: 'unknown' };
      }
      if (nav.isLogin) return nav;
      if (nav.status !== 'expired') expired = false;
    }
    return { isLogin: false, status: expired ? 'expired' : 'unknown' };
  }

  async function fetchCurrentSessionNav() {
    try {
      const resp = await fetch('https://api.bilibili.com/x/web-interface/nav', {
        credentials: 'include',
        cache: 'no-store',
        signal: globalThis.AbortSignal?.timeout?.(15000),
      });
      if (resp.ok === false) throw new Error('接口异常');
      return parseNavResponse(await resp.json());
    } catch {
      return { isLogin: false, status: 'unknown' };
    }
  }

  function verifiedUid(nav, cookies) {
    if (!nav.isLogin || !nav.uid) {
      throw new Error(nav.status === 'expired' ? '登录态已失效，请重新扫码' : '暂时无法核验账号，请稍后重试');
    }
    if (cookies.DedeUserID && String(cookies.DedeUserID) !== nav.uid) {
      throw new Error('账号 UID 与登录凭证不一致，已取消操作');
    }
    return nav.uid;
  }

  // ============================================================================
  // 3.7 圆角毛玻璃全站美化包预设与 CSS 引擎 (ThemePack)
  // ============================================================================
  const GLASS_PRESETS = {
    sakura: {
      id: 'sakura',
      name: '☁️ 晴空微樱',
      desc: '樱粉花雾 · 薰衣草紫与晴空蓝',
      dark: false,
      tint: '255, 241, 250',
      swatch: 'linear-gradient(125deg, #ff9fc9, #ffe2ef 48%, #ccb4ff)',
      bgCss: `
        background-color: #ffe2ef;
        background-image:
          radial-gradient(ellipse 76% 85% at 0% 38%, #ff9fc9, transparent 75%),
          radial-gradient(ellipse 72% 80% at 100% 72%, #ccb4ff, transparent 78%),
          linear-gradient(125deg, #a8dcff, #ffe2ef 52%, #a8dcff);
      `,
      accent: 'rgb(193, 52, 123)',
      accentSoft: 'rgba(193, 52, 123, 0.21)',
    },
    midnight: {
      id: 'midnight',
      name: '🌌 极夜液态',
      desc: '深邃 macOS 曜石暗玻璃 · 夜间护眼',
      dark: true,
      swatch: 'linear-gradient(135deg, #0f1320 0%, #1d1b33 55%, #0f1f30 100%)',
      bgCss: `
        background-color: #0b0e17;
        background-image:
          radial-gradient(ellipse 62% 50% at 14% 12%, rgba(251, 114, 153, 0.12) 0%, transparent 60%),
          radial-gradient(ellipse 62% 50% at 86% 14%, rgba(0, 174, 236, 0.11) 0%, transparent 60%),
          radial-gradient(ellipse 58% 48% at 50% 92%, rgba(99, 102, 241, 0.12) 0%, transparent 60%),
          linear-gradient(180deg, #0b0e17 0%, #0f1422 100%);
      `,
      accent: '#fb7299',
      accentSoft: 'rgba(251, 114, 153, 0.22)',
    },
    glacier: {
      id: 'glacier',
      name: '🧊 冰川银雾',
      desc: '冰湖青蓝 · 银白冰晶冷光',
      dark: false,
      tint: '228, 249, 255',
      swatch: 'linear-gradient(165deg, #75deda, #daf7ff 48%, #86b8ed)',
      bgCss: `
        background-color: #daf7ff;
        background-image:
          radial-gradient(ellipse 76% 85% at 0% 38%, #75deda, transparent 75%),
          radial-gradient(ellipse 72% 80% at 100% 72%, #86b8ed, transparent 78%),
          linear-gradient(165deg, #9cdfff, #daf7ff 52%, #9cdfff);
      `,
      accent: 'rgb(14, 112, 161)',
      accentSoft: 'rgba(14, 112, 161, 0.21)',
    },
    sunset: {
      id: 'sunset',
      name: '🍑 奶油暖光',
      desc: '杏桃橙霞 · 蜂蜜金与奶油白',
      dark: false,
      tint: '255, 246, 222',
      swatch: 'linear-gradient(35deg, #ffac83, #fff0ca 48%, #ffce71)',
      bgCss: `
        background-color: #fff0ca;
        background-image:
          radial-gradient(ellipse 76% 85% at 0% 38%, #ffac83, transparent 75%),
          radial-gradient(ellipse 72% 80% at 100% 72%, #ffce71, transparent 78%),
          linear-gradient(35deg, #ffb29e, #fff0ca 52%, #ffb29e);
      `,
      accent: 'rgb(184, 86, 22)',
      accentSoft: 'rgba(184, 86, 22, 0.21)',
    },
    custom: {
      id: 'custom',
      name: '🖼️ 自定义壁纸',
      desc: '贴链接或上传本地图 · 浮空毛玻璃卡片',
      dark: false,
      swatch: 'linear-gradient(135deg, #334155 0%, #fb7299 50%, #00aeec 100%)',
      bgCss: '',
      accent: '#fb7299',
      accentSoft: 'rgba(251, 114, 153, 0.20)',
    },
  };

  function sanitizeCssUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (!/^(https?:\/\/|data:image\/)/i.test(s)) return '';
    return s.replace(/["'()\\\r\n]/g, '');
  }

  const ThemePack = {
    styleEl: null,
    bgEl: null,

    getEffectivePreset(s, now = new Date()) {
      if (s?.glassAutoNight) {
        const { glassNightStart: start = DEFAULT_SETTINGS.glassNightStart, glassNightEnd: end = DEFAULT_SETTINGS.glassNightEnd } = s;
        const time = now.toTimeString().slice(0, 5);
        if (start <= end ? time >= start && time < end : time >= start || time < end) return 'midnight';
      }
      return s?.glassPreset || DEFAULT_SETTINGS.glassPreset;
    },

    isDisabledOnHost(s, hostname = typeof location !== 'undefined' ? location.hostname : '') {
      if (!hostname || !Array.isArray(s?.glassDisabledHosts)) return false;
      return s.glassDisabledHosts.includes(hostname);
    },

    isDarkActive(s, now = new Date()) {
      const effective = this.getEffectivePreset(s, now);
      if (effective === 'custom') return Boolean(s.glassDarkTone);
      return Boolean((GLASS_PRESETS[effective] || GLASS_PRESETS[DEFAULT_SETTINGS.glassPreset]).dark);
    },

    buildCss(s, options = {}) {
      if (!s || !s.glassEnabled) return '';
      if (this.isDisabledOnHost(s, options.hostname)) return '';
      const effectivePresetId = this.getEffectivePreset(s, options.now);
      const preset = GLASS_PRESETS[effectivePresetId] || GLASS_PRESETS[DEFAULT_SETTINGS.glassPreset];
      const isDark = this.isDarkActive(s, options.now);
      const perfTier = s.glassPerfTier === 'minimal' || s.glassPerfTier === 'balanced' ? s.glassPerfTier : 'rich';
      const radius = Math.max(8, Math.min(24, Number(s.glassRadius) || 14));
      const smRadius = Math.max(6, Math.round(radius * 0.72));
      const rawBlur = Math.max(4, Math.min(32, Number(s.glassBlur) || 20));
      const blur = perfTier === 'minimal' ? 0 : perfTier === 'balanced' ? Math.min(10, rawBlur) : rawBlur;
      const baseOp = Math.max(35, Math.min(92, Number(s.glassOpacity) || 76)) / 100;
      const op = perfTier === 'minimal' ? Math.min(0.96, Math.max(0.88, baseOp + 0.14)) : baseOp;
      const opNav = Math.min(0.94, Math.max(0.62, op - (perfTier === 'minimal' ? 0 : 0.04)));
      const opStrong = Math.min(0.97, op + 0.10);
      const opPopup = Math.min(0.98, Math.max(0.90, op + 0.16));
      const opSoft = Math.max(0.28, op - 0.16);
      const wallUrl = sanitizeCssUrl(s.glassWallpaperUrl);
      const dim = Number(s.glassWallpaperDim ?? DEFAULT_SETTINGS.glassWallpaperDim);
      const wallDim = Math.max(0, Math.min(75, Number.isFinite(dim) ? dim : DEFAULT_SETTINGS.glassWallpaperDim)) / 100;

      const tint = preset.tint || '255, 255, 255';
      const glassBg = isDark
        ? `rgba(18, 22, 34, ${op.toFixed(2)})`
        : `rgba(${tint}, ${op.toFixed(2)})`;
      const glassBgNav = isDark
        ? `rgba(16, 20, 31, ${opNav.toFixed(2)})`
        : `rgba(${tint}, ${opNav.toFixed(2)})`;
      const glassBgStrong = isDark
        ? `rgba(22, 27, 41, ${opStrong.toFixed(2)})`
        : `rgba(${tint}, ${opStrong.toFixed(2)})`;
      const glassBgPopup = isDark
        ? `rgba(20, 25, 38, ${opPopup.toFixed(2)})`
        : `rgba(${tint}, ${opPopup.toFixed(2)})`;
      const glassBgSoft = isDark
        ? `rgba(255, 255, 255, ${(0.06 + opSoft * 0.06).toFixed(2)})`
        : `rgba(${tint}, ${opSoft.toFixed(2)})`;
      const glassBorder = isDark
        ? 'rgba(255, 255, 255, 0.10)'
        : preset.tint ? preset.accentSoft : 'rgba(15, 23, 42, 0.07)';
      const glassInnerHighlight = isDark
        ? 'inset 0 1px 0 rgba(255, 255, 255, 0.07)'
        : 'inset 0 1px 0 rgba(255, 255, 255, 0.90)';
      const glassShadow = isDark
        ? '0 8px 24px -4px rgba(0, 0, 0, 0.36), 0 1px 2px rgba(0, 0, 0, 0.24)'
        : '0 4px 18px -2px rgba(15, 23, 42, 0.055), 0 1px 3px rgba(15, 23, 42, 0.03)';

      const bgLayerRule =
        effectivePresetId === 'custom' && wallUrl
          ? `
            background-color: ${isDark ? '#0b0e17' : '#f4f6fa'};
            background-image:
              linear-gradient(rgba(0, 0, 0, ${wallDim.toFixed(2)}), rgba(0, 0, 0, ${wallDim.toFixed(2)})),
              url("${wallUrl}");
            background-size: cover;
            background-position: center;
            background-repeat: no-repeat;
          `
          : preset.bgCss || GLASS_PRESETS.sakura.bgCss;

      const darkTokenOverrides = isDark
        ? `
          :root, html, body {
            color-scheme: dark !important;
            --bg1: rgba(18, 22, 34, ${op.toFixed(2)}) !important;
            --bg2: rgba(24, 29, 44, ${opStrong.toFixed(2)}) !important;
            --bg3: rgba(32, 39, 58, ${opStrong.toFixed(2)}) !important;
            --bg1_float: rgba(20, 25, 38, ${opPopup.toFixed(2)}) !important;
            --bg2_float: rgba(28, 34, 52, ${opPopup.toFixed(2)}) !important;
            --bg1_rgb: 18, 22, 34 !important;
            --bg2_rgb: 24, 29, 44 !important;
            --bg3_rgb: 32, 39, 58 !important;
            --bg1_float_rgb: 20, 25, 38 !important;
            --v_bg1: rgba(18, 22, 34, ${op.toFixed(2)}) !important;
            --v_bg2: rgba(24, 29, 44, ${opStrong.toFixed(2)}) !important;
            --v_bg3: rgba(32, 39, 58, ${opStrong.toFixed(2)}) !important;
            --v_bg1_float: rgba(20, 25, 38, ${opPopup.toFixed(2)}) !important;
            --v_bg2_float: rgba(28, 34, 52, ${opPopup.toFixed(2)}) !important;
            --Wh0: rgba(18, 22, 34, ${op.toFixed(2)}) !important;
            --Wh0_rgb: 18, 22, 34 !important;
            --Wh0_u: #f3f4f6 !important;
            --Wh0_u_rgb: 243, 244, 246 !important;
            --Ga0: rgba(15, 19, 30, ${op.toFixed(2)}) !important;
            --Ga0_rgb: 15, 19, 30 !important;
            --Ga0_s: rgba(18, 22, 34, ${op.toFixed(2)}) !important;
            --Ga1: rgba(255, 255, 255, 0.07) !important;
            --Ga1_rgb: 32, 39, 58 !important;
            --Ga1_s: rgba(32, 39, 58, ${opStrong.toFixed(2)}) !important;
            --Ga2: rgba(255, 255, 255, 0.12) !important;
            --Ga2_rgb: 44, 52, 74 !important;
            --Ga2_s: rgba(44, 52, 74, ${opStrong.toFixed(2)}) !important;
            --Ga3: rgba(255, 255, 255, 0.16) !important;
            --Ga4: #64748b !important;
            --Ga5: #94a3b8 !important;
            --Ga6: #94a3b8 !important;
            --Ga7: #cbd5e1 !important;
            --Ga8: #cbd5e1 !important;
            --Ga9: #e2e8f0 !important;
            --Ga10: #f3f4f6 !important;
            --graph_white: rgba(255, 255, 255, 0.08) !important;
            --graph_bg_thin: rgba(255, 255, 255, 0.06) !important;
            --graph_bg_regular: rgba(255, 255, 255, 0.10) !important;
            --graph_bg_thick: rgba(255, 255, 255, 0.15) !important;
            --graph_bg_bright: rgba(255, 255, 255, 0.11) !important;
            --v_graph_white: rgba(255, 255, 255, 0.08) !important;
            --v_graph_bg_thin: rgba(255, 255, 255, 0.06) !important;
            --v_graph_bg_regular: rgba(255, 255, 255, 0.10) !important;
            --v_graph_bg_thick: rgba(255, 255, 255, 0.15) !important;
            --text1: #f3f4f6 !important;
            --text2: #cbd5e1 !important;
            --text3: #94a3b8 !important;
            --text4: #64748b !important;
            --v_text1: #f3f4f6 !important;
            --v_text2: #cbd5e1 !important;
            --v_text3: #94a3b8 !important;
            --v_text4: #64748b !important;
            --line_light: rgba(255, 255, 255, 0.08) !important;
            --line_regular: rgba(255, 255, 255, 0.13) !important;
            --line_bold: rgba(255, 255, 255, 0.20) !important;
            --v_line_light: rgba(255, 255, 255, 0.08) !important;
            --v_line_regular: rgba(255, 255, 255, 0.13) !important;
            --v_line_bold: rgba(255, 255, 255, 0.20) !important;
            --v_line_border: rgba(255, 255, 255, 0.14) !important;
            color: #f3f4f6;
          }
          .bili-video-card__info--tit,
          .bili-video-card__info--tit a,
          .video-info-title-inner .video-title,
          h1.video-title,
          .up-name,
          .video-page-card-small .title,
          .bili-header__channel .channel-link,
          .bili-header__bar .entry-title,
          .bili-header__bar .right-entry-text,
          .bili-header__bar .left-entry__title,
          .bili-dyn-title__text,
          .bili-rich-text__content {
            color: #f3f4f6 !important;
          }
          .nav-search-input,
          .search-input-el,
          .nav-search-content,
          input.nav-search-content,
          #biliGameHeader input,
          .nav-header-search-bar input,
          input#keyword-search,
          .classroom-wrapper .search-input {
            color: #f8fafc !important;
          }
          .nav-search-input::placeholder,
          .search-input-el::placeholder,
          .nav-search-content::placeholder,
          input.nav-search-content::placeholder,
          #biliGameHeader input::placeholder,
          .nav-header-search-bar input::placeholder,
          input#keyword-search::placeholder,
          .classroom-wrapper .search-input::placeholder {
            color: #94a3b8 !important;
          }
        `
        : `
          :root {
            --bg1: rgba(${tint}, ${op.toFixed(2)}) !important;
            --bg1_float: rgba(${tint}, ${opPopup.toFixed(2)}) !important;
            --v_bg1: rgba(${tint}, ${op.toFixed(2)}) !important;
            --v_bg1_float: rgba(${tint}, ${opPopup.toFixed(2)}) !important;
            --line_light: rgba(15, 23, 42, 0.07) !important;
          }
        `;

      const hoverLiftCss = s.glassHoverLift && perfTier === 'rich'
        ? `
          .bili-video-card,
          .video-page-card-small,
          .bili-dyn-item {
            transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.22s ease, border-color 0.22s ease !important;
          }
          .bili-video-card:hover,
          .video-page-card-small:hover {
            transform: translateY(-2px) !important;
            border-color: ${isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(15, 23, 42, 0.13)'} !important;
            box-shadow: 0 12px 28px -6px rgba(15, 23, 42, ${isDark ? '0.50' : '0.12'}), ${glassInnerHighlight} !important;
          }
        `
        : '';

      const framedPlayer = ':has(.bpx-player-container):not(:has([data-screen="full"], [data-screen="web"], :fullscreen)):not(:fullscreen)';
      const shadowTarget = `#playerWrap${framedPlayer}, #bilibili-player${framedPlayer}:not(#playerWrap *), .bpx-player-container:not(#playerWrap *, #bilibili-player *, [data-screen="full"], [data-screen="web"])`;
      const playerShadowCss = s.glassPlayerGlow
        ? `
          ${shadowTarget} {
            box-shadow: 0 20px 50px -12px rgba(15, 23, 42, ${isDark ? '0.62' : '0.22'}), 0 0 0 1px ${preset.accentSoft}, 0 0 24px ${preset.accentSoft} !important;
          }
        `
        : `
          ${shadowTarget} {
            box-shadow: 0 18px 46px -12px rgba(15, 23, 42, ${isDark ? '0.60' : '0.20'}), 0 0 0 1px ${isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)'} !important;
          }
        `;

      const rawCss = `
        /* === BiliPulse 圆角毛玻璃美化包 v1.4 (${preset.id} / ${perfTier}) === */
        :root {
          --bp-glass-r: ${radius}px;
          --bp-glass-r-sm: ${smRadius}px;
          --bp-glass-blur: ${blur}px;
          --bp-glass-bg: ${glassBg};
          --bp-glass-bg-nav: ${glassBgNav};
          --bp-glass-bg-strong: ${glassBgStrong};
          --bp-glass-bg-popup: ${glassBgPopup};
          --bp-glass-bg-soft: ${glassBgSoft};
          --bp-glass-border: ${glassBorder};
          --bp-glass-shadow: ${glassShadow};
          --bp-glass-inset: ${glassInnerHighlight};
        }

        ${darkTokenOverrides}

        #bilipulse-glass-bg {
          position: fixed !important;
          inset: 0 !important;
          z-index: -1 !important;
          pointer-events: none !important;
          ${bgLayerRule}
        }

        /* 外层容器透明化，让底层克制柔雾/自定义壁纸自然透出 */
        html,
        body,
        #app,
        .bili-feed4,
        .bili-feed4-layout,
        .video-container-v1,
        .bili-dyn-home--member,
        .search-layout,
        .search-header,
        .bili-layout,
        .large-header,
        .bili-header,
        .bili-header__channel,
        #blive-home,
        #blive-home .bg-bg,
        #blive-home .min-w-1190px,
        .live-home-page,
        .live-room-app,
        #home-v2-content,
        .biligame-app,
        .game-center-container,
        body.theme-light,
        .show-home,
        .project-list-wrapper,
        .home-v3-app-container,
        .popular-container,
        .popular-video-container,
        .classroom-wrapper,
        .classroom-innerWrapper,
        .read-home,
        .article-container,
        .history-wrap,
        .space-main,
        .s-space {
          background-color: transparent !important;
          background-image: none !important;
        }

        /* 页脚统一磨砂玻璃 */
        .bili-footer,
        .footer.bili-footer,
        #home_footer,
        #biliGameFooter,
        .bili-game-footer,
        .footer-wrp,
        div.footer:not(.bili-header *) {
          background: var(--bp-glass-bg-nav) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          border-top: 1px solid var(--bp-glass-border) !important;
        }
        ${isDark ? `
        .bili-footer,
        .bili-footer a,
        .bili-footer span,
        #biliGameFooter,
        #biliGameFooter a,
        #biliGameFooter span,
        .footer-wrp,
        .footer-wrp a {
          color: #cbd5e1 !important;
        }
        ` : ''}

        /* ==============================================================
           层叠上下文保护：彻底杜绝搜索联想/顶栏弹窗被下方卡片和标签遮挡
           ============================================================== */
        .bili-header,
        .bili-header__bar {
          z-index: 2000 !important;
        }
        .search-header,
        .search-input-container,
        .search-input-wrap,
        .center-search-container,
        .center-search__bar {
          position: relative;
          z-index: 1600 !important;
          overflow: visible !important;
        }
        .search-fixed-header {
          position: fixed !important;
          z-index: 1900 !important;
          overflow: visible !important;
        }
        .search-panel,
        .trending-panel,
        .search-input-wrap .search-panel,
        .v-popover,
        .v-popover-content {
          z-index: 2600 !important;
        }
        .search-tabs,
        .vui_tabs,
        .search-conditions,
        .search-page-wrapper,
        .search-all-list,
        .video-list,
        .feed-card,
        .bili-video-card {
          position: relative;
          z-index: 1;
        }
        .bili-video-card:hover {
          z-index: 3;
        }

        /* 顶栏通透磨砂玻璃（覆盖首页滚落顶栏、视频页/搜索页 mini-header） */
        .bili-header .bili-header__bar.slide-down,
        .bili-header .bili-header__bar.fixed-header,
        .fixed-header .bili-header__bar,
        .mini-header,
        .bili-header__bar.mini-header,
        .bili-header .bili-header__bar:not(.bili-header__bar--transparent),
        .header-channel-fixed,
        .search-fixed-header {
          background: var(--bp-glass-bg-nav) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          border-bottom: 1px solid var(--bp-glass-border) !important;
          box-shadow: 0 2px 16px rgba(15, 23, 42, ${isDark ? '0.32' : '0.045'}), var(--bp-glass-inset) !important;
        }

        /* 搜索框（首页顶栏用圆角胶囊，搜索页主框用与联想框协调的圆角） */
        #nav-searchform,
        .center-search__bar .nav-search-content {
          border-radius: 999px !important;
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          box-shadow: var(--bp-glass-inset) !important;
        }
        .search-input-wrap {
          border-radius: var(--bp-glass-r) !important;
          background: var(--bp-glass-bg-strong) !important;
          border: 1px solid var(--bp-glass-border) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
        }
        .search-input-wrap .search-button {
          border-radius: calc(var(--bp-glass-r) - 4px) !important;
        }

        /* 弹出浮层与搜索联想下拉菜单（高清晰磨砂，绝不透底模糊字） */
        .v-popover-content,
        .search-panel,
        .trending-panel,
        .avatar-panel-popover,
        .history-panel-popover,
        .dynamic-panel-popover,
        .favorite-panel-popover,
        .message-panel-popover,
        .vip-popover,
        .bili-header .popover-video-card {
          background: var(--bp-glass-bg-popup) !important;
          backdrop-filter: blur(calc(var(--bp-glass-blur) + 6px)) saturate(185%) !important;
          -webkit-backdrop-filter: blur(calc(var(--bp-glass-blur) + 6px)) saturate(185%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: 0 18px 44px -8px rgba(15, 23, 42, ${isDark ? '0.52' : '0.15'}), var(--bp-glass-inset) !important;
        }
        .search-input-wrap .search-panel {
          margin-top: 8px !important;
          overflow: hidden !important;
        }

        /* 搜索页筛选按钮 & 首页频道按钮圆角协调 */
        .search-condition-row .vui_button,
        .bili-header__channel .channel-items__left .channel-link,
        .bili-header__channel .channel-items__right .channel-link__right,
        .feed-roll-btn .roll-btn,
        .palette-button-wrap .primary-btn {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(160%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(160%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r-sm) !important;
          box-shadow: var(--bp-glass-inset) !important;
        }

        /* 首页 & 搜索页视频卡片 */
        .bili-video-card {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          padding: 8px !important;
          overflow: hidden !important;
        }
        .bili-video-card .bili-video-card__image--wrap,
        .bili-video-card .bili-video-card__cover,
        .recommended-swipe-body,
        .carousel-area {
          border-radius: var(--bp-glass-r-sm) !important;
          overflow: hidden !important;
        }
        .bili-video-card .bili-video-card__info {
          padding: 6px 4px 2px !important;
        }

        /* ==============================================================
           播放器完整四角圆角修复：clip-path 精准裁切硬件加速视频层顶角
           ============================================================== */
        /* 视频层之外还有站点的黑色占位层。外框透明，内部包装层一并裁切。 */
        :is(#playerWrap, #bilibili-player, .player-wrap, .bpx-player-root)${framedPlayer} {
          border-radius: var(--bp-glass-r) !important;
          background: transparent !important;
          overflow: clip !important;
        }
        .bpx-player-container:not([data-screen="full"]):not([data-screen="web"]) {
          border-radius: var(--bp-glass-r) !important;
          overflow: hidden !important;
          background: transparent !important;
        }
        .bpx-player-container:not([data-screen="full"]):not([data-screen="web"]) .bpx-player-primary-area {
          border-radius: var(--bp-glass-r) !important;
          overflow: hidden !important;
          background: transparent !important;
        }
        .bpx-player-container:not([data-screen="full"]):not([data-screen="web"]) .bpx-player-video-area {
          border-radius: var(--bp-glass-r) var(--bp-glass-r) 0 0 !important;
          overflow: hidden !important;
          clip-path: inset(0 round var(--bp-glass-r) var(--bp-glass-r) 0 0) !important;
        }
        .bpx-player-container[data-screen="full"],
        .bpx-player-container[data-screen="web"],
        .bpx-player-container[data-screen="full"] .bpx-player-primary-area,
        .bpx-player-container[data-screen="web"] .bpx-player-primary-area,
        .bpx-player-container[data-screen="full"] .bpx-player-video-area,
        .bpx-player-container[data-screen="web"] .bpx-player-video-area {
          border-radius: 0 !important;
          clip-path: none !important;
          box-shadow: none !important;
        }

        /* 播放器底部弹幕发送栏与视频区一体衔接 + 圆润胶囊输入条 */
        .bpx-player-sending-area {
          background: transparent !important;
        }
        .bpx-player-container:not([data-screen="full"]):not([data-screen="web"]) .bpx-player-sending-bar {
          background: var(--bp-glass-bg-strong) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          border-top: 1px solid var(--bp-glass-border) !important;
          border-radius: 0 0 var(--bp-glass-r) var(--bp-glass-r) !important;
        }
        .bpx-player-sending-bar .bpx-player-dm-input-wrap,
        .bpx-player-sending-bar .bpx-player-video-inputbar {
          border-radius: 999px !important;
          overflow: hidden !important;
        }
        .bpx-player-sending-bar .bpx-player-dm-btn-send,
        .bpx-player-sending-bar .bpx-player-dm-btn-send .bui-button {
          border-radius: 0 999px 999px 0 !important;
        }
        .bpx-player-ctrl-playbackrate-menu,
        .bpx-player-ctrl-quality-menu,
        .bpx-player-ctrl-setting-box,
        .bpx-player-dm-setting-box {
          border-radius: var(--bp-glass-r-sm) !important;
          backdrop-filter: blur(16px) saturate(170%) !important;
          -webkit-backdrop-filter: blur(16px) saturate(170%) !important;
          border: 1px solid rgba(255, 255, 255, 0.14) !important;
        }

        ${playerShadowCss}

        /* 播放页标题区 / 工具条 / 简介 / 标签 / 评论区 / 右侧栏卡片 */
        #viewbox_report,
        .video-info-container,
        .video-toolbar-container,
        .video-desc-container,
        .video-tag-container,
        .up-panel-container,
        .up-info-container,
        .base-video-sections-v1,
        .video-pod,
        #multi_page,
        .danmaku-box,
        .video-page-card-small,
        #commentapp,
        .comment-container,
        .bili-dyn-item,
        .bili-dyn-publishing,
        .bili-dyn-up-list,
        .bili-dyn-my-info,
        .bili-dyn-live-users,
        .bili-dyn-topic-box,
        .bili-dyn-list-tabs,
        .n-inner,
        .col-1,
        .col-2 .section {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
        }
        /* 避免 #viewbox_report 与内部 .video-info-container 双层嵌套重复玻璃框 */
        #viewbox_report .video-info-container {
          background: transparent !important;
          backdrop-filter: none !important;
          -webkit-backdrop-filter: none !important;
          border: none !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
        }

        #viewbox_report,
        .video-info-container,
        .video-toolbar-container,
        .video-desc-container,
        .video-tag-container,
        #commentapp,
        .comment-container {
          padding: 12px 16px !important;
          margin-bottom: 12px !important;
        }
        .video-toolbar-container {
          margin-top: 12px !important;
          border-bottom: 1px solid var(--bp-glass-border) !important;
        }
        .up-panel-container,
        .base-video-sections-v1,
        .video-pod,
        #multi_page,
        .danmaku-box {
          padding: 10px 12px !important;
          margin-bottom: 12px !important;
        }
        .video-page-card-small {
          padding: 8px !important;
          margin-bottom: 10px !important;
        }
        .video-page-card-small .pic-box,
        .video-page-card-small .framepreview-box {
          border-radius: var(--bp-glass-r-sm) !important;
          overflow: hidden !important;
        }
        .tag-panel .tag-link,
        .video-tag-container .tag-link {
          border-radius: 999px !important;
          background: var(--bp-glass-bg-soft) !important;
          border: 1px solid var(--bp-glass-border) !important;
        }

        /* ==============================================================
           消息中心全面适配 (message.bilibili.com：系统通知 / 我的消息 / 回复 / @ / 赞 / 设置)
           ============================================================== */
        .message-bgc,
        .message-bg {
          display: none !important;
        }
        .message-layout {
          background: transparent !important;
          padding: 14px 0 !important;
          gap: 12px !important;
          box-sizing: border-box !important;
        }
        .message-aside {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          box-sizing: border-box !important;
          overflow: hidden !important;
        }
        .message-sidebar__title {
          color: ${isDark ? '#f3f4f6' : '#1e293b'} !important;
        }
        .message-sidebar ul {
          padding: 0 8px !important;
        }
        .message-sidebar ul li {
          padding-left: 24px !important;
          border-radius: var(--bp-glass-r-sm) !important;
          margin-bottom: 2px !important;
          transition: background 0.16s ease, color 0.16s ease !important;
        }
        .message-sidebar ul li:hover,
        .message-sidebar ul li.is-active {
          background: ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.05)'} !important;
        }
        .message-sidebar__item-icon {
          left: 10px !important;
        }
        .message-sidebar__div {
          border-top: 1px solid var(--bp-glass-border) !important;
          margin: 10px 12px !important;
        }

        .message-main {
          background: transparent !important;
          flex: 1 !important;
          min-width: 0 !important;
          width: auto !important;
          padding-top: 0 !important;
          display: flex !important;
          flex-direction: column !important;
        }
        .message-header {
          width: 100% !important;
          margin: 0 0 10px 0 !important;
          padding: 0 16px !important;
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          color: ${isDark ? '#f3f4f6' : '#1e293b'} !important;
          font-weight: 600 !important;
        }
        .message-content {
          height: calc(100% - 52px) !important;
          padding: 0 !important;
          scrollbar-width: thin;
          scrollbar-color: ${isDark ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.16)'} transparent;
        }
        .message-content__wrapper:not(.m-infinite-scroll) {
          padding-right: 0 !important;
        }
        .message-content__wrapper.m-infinite-scroll {
          padding-right: 6px !important;
        }

        /* 系统通知 / 回复 / @ / 赞 / 设置卡片 */
        .message-box-shadow {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          overflow: hidden !important;
        }
        .system .system-layout .system-list .system-item {
          margin-bottom: 12px !important;
        }
        .message-reply-box__input {
          border-radius: var(--bp-glass-r-sm) !important;
          background: ${isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.72)'} !important;
          border-color: var(--bp-glass-border) !important;
        }
        .message-reply-box__pub {
          border-radius: var(--bp-glass-r-sm) !important;
        }

        /* 我的消息 · 私信 IM 聊天面板（CSS Module 哈希无关前缀选择器） */
        [class^="_IM_"],
        [class*=" _IM_"] {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(170%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          box-sizing: border-box !important;
          overflow: hidden !important;
        }
        [class^="_ChatWindow_"],
        [class*=" _ChatWindow_"],
        [class^="_MessageList_"],
        [class*=" _MessageList_"] {
          background: ${isDark ? 'rgba(11, 14, 23, 0.36)' : 'rgba(241, 245, 249, 0.42)'} !important;
        }
        [class^="_ChatListBottomBar_"],
        [class*=" _ChatListBottomBar_"],
        [class^="_ChatLimit_"],
        [class*=" _ChatLimit_"] {
          background: ${isDark ? 'rgba(18, 22, 34, 0.55)' : 'rgba(255, 255, 255, 0.55)'} !important;
          border-color: var(--bp-glass-border) !important;
        }
        [class^="_SessionItem_"],
        [class*=" _SessionItem_"] {
          transition: background 0.15s ease !important;
        }
        [class^="_SessionItem_"]:hover,
        [class*=" _SessionItem_"]:hover,
        [class^="_SessionItemIsActive_"],
        [class*=" _SessionItemIsActive_"] {
          background: ${isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.05)'} !important;
        }
        [class^="_MessageSendBox__SendBtn_"],
        [class*=" _MessageSendBox__SendBtn_"] {
          border-radius: 999px !important;
        }

        /* ==============================================================
           直播页面适配 (live.bilibili.com：首页 / 分区 / 直播间)
           ============================================================== */
        .link-navbar-wrap,
        .link-navbar,
        .link-navbar-ctnr {
          background: var(--bp-glass-bg-nav) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          border-bottom: 1px solid var(--bp-glass-border) !important;
          box-shadow: 0 2px 16px rgba(15, 23, 42, ${isDark ? '0.32' : '0.045'}), var(--bp-glass-inset) !important;
        }
        .link-navbar #nav-searchform,
        .link-navbar .search-bar {
          background: var(--bp-glass-bg) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: 999px !important;
          box-shadow: var(--bp-glass-inset) !important;
        }
        .link-navbar .search-bar input,
        .link-navbar input.nav-search-content {
          background: transparent !important;
        }
        nav[aria-label="直播分区"] a,
        nav[aria-label="直播分区"] button,
        nav[aria-label="直播分区"] [role="button"] {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r-sm) !important;
          box-shadow: var(--bp-glass-inset) !important;
        }
        #blive-home [class*="bg-bg-"],
        #blive-home [class*="bg-graph_bg"],
        #blive-home [class*="bg-white"],
        .live-card,
        .room-card-wrapper,
        #head-info-vm,
        #aside-area-vm,
        #gift-control-vm,
        #rank-list-vm,
        .chat-history-panel,
        .live-room-app .app-content .player-and-aside-area .aside-area {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
        }
        #blive-home a.group.block {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          padding: 6px !important;
          overflow: hidden !important;
        }
        #blive-home a.group.block img {
          border-radius: var(--bp-glass-r-sm) !important;
        }
        ${isDark ? `
        .link-navbar .nav-title,
        .link-navbar .nav-item,
        .link-navbar a:not(.bg-brand_pink),
        .link-navbar .entry-title,
        .link-navbar .icon-font,
        nav[aria-label="直播分区"] a,
        nav[aria-label="直播分区"] button,
        #blive-home h1,
        #blive-home h2,
        #blive-home h3,
        #blive-home a.group.block,
        #blive-home [class*="text-text1"],
        #head-info-vm .room-owner-username,
        #head-info-vm .header-info-ctnr {
          color: #f3f4f6 !important;
        }
        #blive-home [class*="text-text2"],
        #blive-home [class*="text-text3"] {
          color: #cbd5e1 !important;
        }
        ` : ''}

        /* ==============================================================
           游戏中心适配 (game.bilibili.com -> www.biligame.com)
           ============================================================== */
        #biliGameHeader,
        .gc-header {
          background: var(--bp-glass-bg-nav) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          border-bottom: 1px solid var(--bp-glass-border) !important;
          box-shadow: 0 2px 16px rgba(15, 23, 42, ${isDark ? '0.32' : '0.045'}), var(--bp-glass-inset) !important;
        }
        #biliGameHeader input {
          background: var(--bp-glass-bg) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: 999px !important;
        }
        .game-card,
        .game-card.theme-light,
        .game-card.theme-dark,
        #home-v2-content .rank-card,
        #home-v2-content .ranking-list,
        #home-v2-content .section-card {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
        }
        ${isDark ? `
        #biliGameHeader a,
        #biliGameHeader span,
        #home-v2-content h1,
        #home-v2-content h2,
        #home-v2-content h3,
        #home-v2-content .header,
        .game-card,
        .game-card a,
        .game-card .title,
        .game-card .name {
          color: #f3f4f6 !important;
        }
        .game-card .category,
        .game-card .desc {
          color: #cbd5e1 !important;
        }
        ` : ''}

        /* ==============================================================
           会员购适配 (show.bilibili.com)
           ============================================================== */
        .nav-header-wrapper {
          background: var(--bp-glass-bg-nav) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          border-bottom: 1px solid var(--bp-glass-border) !important;
          box-shadow: 0 2px 16px rgba(15, 23, 42, ${isDark ? '0.32' : '0.045'}), var(--bp-glass-inset) !important;
        }
        .nav-header-search-bar {
          background: var(--bp-glass-bg) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: 999px !important;
        }
        .nav-header-search-bar input {
          background: transparent !important;
        }
        .showhome__switch__container,
        .selector-wrapper {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border-bottom: 1px solid var(--bp-glass-border) !important;
        }
        .project-list-item,
        .goods-item {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          overflow: hidden !important;
        }
        .project-list-item .project-list-item-img {
          border-radius: var(--bp-glass-r-sm) !important;
          overflow: hidden !important;
        }
        ${isDark ? `
        .nav-header a,
        .nav-header span,
        .nav-header-mainsite,
        .showhome__switch__container,
        .showhome__switch__container a,
        .selector-wrapper,
        .city-item,
        .selector-item,
        .project-list-item .project-list-item-title,
        .project-list-item-detail {
          color: #f3f4f6 !important;
        }
        .project-list-item .project-list-item-time,
        .project-list-item .project-list-item-address {
          color: #cbd5e1 !important;
        }
        ` : ''}

        /* ==============================================================
           哔哩哔哩漫画适配 (manga.bilibili.com · 仅美化壳层，不动阅读器画布)
           ============================================================== */
        nav.fixed.bg-surface {
          background: var(--bp-glass-bg-nav) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(180%) !important;
          border-bottom: 1px solid var(--bp-glass-border) !important;
        }
        div.bg-surface,
        main.bg-surface {
          background: transparent !important;
        }
        input#keyword-search {
          background: var(--bp-glass-bg) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: 999px !important;
        }
        [class*="SectionNavigator"],
        [aria-label="排行榜"],
        .manga-card,
        .comic-card {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
        }
        ${isDark ? `
        html.theme-light nav.bg-surface a,
        html.theme-light nav.bg-surface span,
        html.theme-light nav.bg-surface button,
        html.theme-light [aria-label="排行榜"],
        html.theme-light [aria-label="排行榜"] a,
        html.theme-light [class*="SectionNavigator"] a,
        html.theme-light [class*="SectionNavigator"] button {
          color: #f3f4f6 !important;
        }
        ` : ''}

        /* ==============================================================
           主站二级频道页 (番剧/影视/热门/排行榜/课堂/专栏/历史/空间)
           ============================================================== */
        .home-index-wrapper,
        .home-page-switch-wrapper,
        .channel-entry.section,
        .popular-container .nav-tabs,
        .classroom-wrapper .nav,
        .classroom-wrapper .search-container,
        .article-container__content,
        .article-holder,
        .history-record,
        .fav-main,
        .fav-sidenav,
        .security-left,
        .security-right {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
        }
        .classroom-wrapper .search-container {
          border-radius: 999px !important;
        }
        .classroom-wrapper ul.list.calculated li {
          background: var(--bp-glass-bg-soft) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r-sm) !important;
        }
        .popular-container .video-card,
        .rank-container .rank-item,
        .classroom-wrapper li.block-list-item {
          background: var(--bp-glass-bg) !important;
          backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          -webkit-backdrop-filter: blur(var(--bp-glass-blur)) saturate(165%) !important;
          border: 1px solid var(--bp-glass-border) !important;
          border-radius: var(--bp-glass-r) !important;
          box-shadow: var(--bp-glass-shadow), var(--bp-glass-inset) !important;
          padding: 8px !important;
          overflow: hidden !important;
        }
        a.season-cover .season-cover-img,
        .popular-container .video-card__content,
        .classroom-wrapper li.block-list-item .block-list-item-img {
          border-radius: var(--bp-glass-r-sm) !important;
          overflow: hidden !important;
        }
        ${isDark ? `
        .season-cover-title,
        .home-v3-app-container h2,
        .home-v3-app-container h3,
        .popular-container .nav-tabs__item,
        .popular-container .video-card__info .video-name,
        .classroom-wrapper li.block-list-item .block-list-item-title,
        .classroom-wrapper ul.list.calculated li {
          color: #f3f4f6 !important;
        }
        .popular-container .video-card__info,
        .classroom-wrapper li.block-list-item .block-list-item-desc {
          color: #cbd5e1 !important;
        }
        ` : ''}

        ${hoverLiftCss}
      `;
      return perfTier === 'minimal' ? this.stripBackdrop(rawCss) : rawCss;
    },

    stripBackdrop(css) {
      return css.replace(/^\s*(?:-webkit-)?backdrop-filter\s*:[^;]+;\s*$/gim, '');
    },

    nightTimer: null,
    scheduleNightSwitch(s) {
      clearTimeout(this.nightTimer);
      this.nightTimer = null;
      if (!s.glassEnabled || !s.glassAutoNight || this.isDisabledOnHost(s) || s.glassNightStart === s.glassNightEnd) return;
      const now = new Date();
      const delays = [s.glassNightStart, s.glassNightEnd].map(time => {
        const [hour, minute] = time.split(':').map(Number);
        const next = new Date(now);
        next.setHours(hour, minute, 0, 0);
        if (next <= now) next.setDate(next.getDate() + 1);
        return next - now;
      });
      this.nightTimer = setTimeout(() => this.apply(), Math.min(...delays));
    },

    apply() {
      const s = Store.getSettings();
      this.scheduleNightSwitch(s);
      if (!s.glassEnabled || this.isDisabledOnHost(s)) {
        if (this.styleEl) this.styleEl.textContent = '';
        if (this.bgEl) this.bgEl.remove(), (this.bgEl = null);
        document.documentElement?.style?.removeProperty?.('color-scheme');
        UIManager.syncPanelTheme?.();
        return;
      }

      document.documentElement?.style?.setProperty?.('color-scheme', this.isDarkActive(s) ? 'dark' : 'light');

      if (!this.bgEl) {
        this.bgEl = document.createElement('div');
        this.bgEl.id = 'bilipulse-glass-bg';
        (document.body || document.documentElement).prepend(this.bgEl);
      }

      if (!this.styleEl) {
        this.styleEl = document.createElement('style');
        this.styleEl.id = 'bilipulse-glass-style';
        (document.head || document.documentElement).appendChild(this.styleEl);
      }
      this.styleEl.textContent = this.buildCss(s);
      UIManager.syncPanelTheme?.();
    },
  };

  // ============================================================================
  // 6. 多账号管理核心引擎 (无感秒切 + 扫码添加永不互踢 + 防误退保护)
  // ============================================================================
  const AccountManager = {
    currentNav: null,
    qrPollTimer: null,
    qrSession: null,
    changingSession: false,
    onStateChange: null,

    emitChange() {
      if (typeof this.onStateChange === 'function') {
        this.onStateChange();
      }
    },

    // 共享标记也用于废弃切号前已发出、切号后才返回的请求。
    sessionVersion() {
      const change = GM_getValue(STORAGE_KEYS.SESSION_CHANGE, null);
      return this.changingSession || change?.until > Date.now() ? null : (change?.id || '');
    },

    async init() {
      const version = this.sessionVersion();
      if (version === null) return;
      const nav = await fetchCurrentSessionNav();
      if (this.sessionVersion() !== version) return;
      this.currentNav = nav;
      if (nav.isLogin) {
        if (Store.getSettings().autoCaptureAccount && CookieBridge.isSupported()) {
          await this.captureCurrentAccount({ silent: true, navData: nav });
        } else {
          Store.setActiveUid(nav.uid);
        }
      } else if (nav.status === 'expired') {
        Store.setActiveUid('');
      }
      this.emitChange();
    },

    upsertAccount(accountData) {
      const accounts = Store.getAccounts();
      const uid = String(accountData.uid);
      const idx = accounts.findIndex((a) => String(a.uid) === uid);
      const now = Date.now();
      if (idx >= 0) {
        const prev = accounts[idx];
        const renewed = accountData.cookies?.SESSDATA && prev.cookies?.SESSDATA !== accountData.cookies.SESSDATA;
        accounts[idx] = {
          ...prev,
          ...accountData,
          uid,
          alias: accountData.alias !== undefined ? accountData.alias : (prev.alias || ''),
          cookies: renewed ? accountData.cookies : { ...prev.cookies, ...accountData.cookies },
          refreshToken: accountData.refreshToken ?? (renewed ? '' : prev.refreshToken),
          cookieMeta: accountData.cookieMeta ?? (renewed ? {} : prev.cookieMeta),
          updatedAt: now,
          status: accountData.status || 'valid',
        };
      } else {
        accounts.push({
          uid,
          uname: accountData.uname || `UID_${uid}`,
          alias: accountData.alias || '',
          face: accountData.face || '',
          level: accountData.level ?? 0,
          vipStatus: accountData.vipStatus ?? 0,
          vipLabel: accountData.vipLabel || '',
          money: accountData.money ?? null,
          cookies: accountData.cookies || {},
          cookieMeta: accountData.cookieMeta || {},
          refreshToken: accountData.refreshToken || '',
          addedAt: now,
          updatedAt: now,
          status: accountData.status || 'valid',
        });
      }
      Store.saveAccounts(accounts);
      this.emitChange();
      return accounts;
    },

    // Cookie 跨子域共享，而 localStorage 按来源隔离，不能把其他子域留下的旧令牌存到新账号。
    readRefreshToken(uid, token) {
      if (!token) return undefined;
      const belongsToOther = Store.getAccounts().some((a) => String(a.uid) !== uid && a.refreshToken === token);
      return belongsToOther ? undefined : token;
    },

    async captureCurrentAccount({ silent = false, navData = null } = {}) {
      if (!CookieBridge.isSupported()) {
        if (!silent) UIManager.toast('需要 Tampermonkey 5.0+ 或 ScriptCat 以支持读写 HttpOnly Cookie', 'warn');
        return null;
      }
      try {
        const version = this.sessionVersion();
        if (version === null) throw new Error('正在切换账号，请稍后再试');
        const [{ cookies, meta }, nav] = await Promise.all([
          CookieBridge.readCurrentAuthCookies(),
          navData ? Promise.resolve(navData) : fetchCurrentSessionNav(),
        ]);
        if (this.sessionVersion() !== version) throw new Error('登录状态已变化，请重新保存');
        if (!cookies.SESSDATA) {
          if (!silent) UIManager.toast('当前未检测到有效登录态（缺少 SESSDATA）', 'warn');
          return null;
        }
        const uid = verifiedUid(nav, cookies);
        if (!cookies.DedeUserID) throw new Error('缺少 DedeUserID，未覆盖账号库');
        let refreshToken;
        try {
          refreshToken = this.readRefreshToken(uid, localStorage.getItem('ac_time_value'));
        } catch {
          // ignore
        }
        this.upsertAccount({
          uid,
          uname: nav.uname || `UID_${uid}`,
          face: nav.face || '',
          level: nav.level ?? 0,
          vipStatus: nav.vipStatus ?? 0,
          vipLabel: nav.vipLabel || '',
          money: nav.money ?? null,
          cookies,
          cookieMeta: meta,
          refreshToken,
        });
        Store.setActiveUid(uid);
        this.currentNav = nav;
        if (!silent) {
          UIManager.toast(`已保存账号：${nav.uname || uid}`, 'success');
        }
        return uid;
      } catch (err) {
        if (!silent) UIManager.toast(`保存账号失败：${err.message}`, 'error');
        return null;
      }
    },

    async switchTo(uid, modeOverride = null) {
      const target = Store.getAccounts().find((a) => String(a.uid) === String(uid));
      if (!target?.cookies?.SESSDATA ||
          (target.cookies.DedeUserID && String(target.cookies.DedeUserID) !== String(uid))) {
        UIManager.toast('该账号凭证不完整或 UID 不符，请重新扫码添加', 'error');
        return false;
      }
      return this.changeSession(target, modeOverride || Store.getSettings().switchMode);
    },

    async changeSession(target, mode) {
      if (!CookieBridge.isSupported()) {
        UIManager.toast('当前油猴不支持 GM_cookie，无法切换登录状态', 'error');
        return false;
      }
      const busy = () => {
        UIManager.toast('正在切换账号，请稍后再试', 'warn');
        return false;
      };
      if (this.sessionVersion() === null) return busy();
      this.changingSession = true;
      const run = async () => {
        // Web Locks 负责同源标签页。GM 标记覆盖其他 B 站子域，并允许异常退出后超时恢复。
        const key = STORAGE_KEYS.SESSION_CHANGE;
        if (GM_getValue(key, null)?.until > Date.now()) return busy();
        const id = Date.now() + '-' + Math.random();
        GM_setValue(key, { id, until: Date.now() + 60000 });
        const ownsChange = () => GM_getValue(key, null)?.id === id;
        try {
          return await this.applySession(target, mode, ownsChange);
        } finally {
          if (ownsChange()) GM_setValue(key, { id, until: 0 });
        }
      };
      try {
        const locks = globalThis.navigator?.locks;
        if (locks?.request) {
          return await locks.request('bilipulse-session', { ifAvailable: true }, (lock) => lock ? run() : busy());
        }
        return await run();
      } catch (err) {
        UIManager.toast(`登录状态更新失败：${err.message}`, 'error');
        return false;
      } finally {
        this.changingSession = false;
      }
    },

    async applySession(target, mode, ownsChange) {
      const previous = await CookieBridge.readCurrentAuthCookies();
      const oldUid = Store.getActiveUid();
      const oldToken = localStorage.getItem('ac_time_value');
      const setToken = (value) => {
        if (value == null) localStorage.removeItem('ac_time_value');
        else localStorage.setItem('ac_time_value', value);
      };
      if (!ownsChange()) throw new Error('其他标签页正在切换账号');
      if (previous.cookies.SESSDATA && previous.cookies.DedeUserID === oldUid && oldUid !== target?.uid) {
        const accounts = Store.getAccounts();
        const current = accounts.find((a) => String(a.uid) === oldUid);
        if (current) {
          current.cookies = previous.cookies;
          current.cookieMeta = previous.meta;
          const token = this.readRefreshToken(oldUid, oldToken);
          if (token) current.refreshToken = token;
          current.updatedAt = Date.now();
          Store.saveAccounts(accounts);
        }
      }

      let nav = { isLogin: false };
      try {
        if (target) {
          await CookieBridge.writeAuthCookies(target.cookies, target.cookieMeta || {});
          nav = await fetchCurrentSessionNav();
          if (verifiedUid(nav, target.cookies) !== String(target.uid)) {
            throw new Error('当前登录身份与目标账号不符');
          }
        } else {
          await CookieBridge.clearAllAuthCookies();
        }
        if (!ownsChange()) throw new Error('其他标签页已更改登录状态');
        setToken(target?.refreshToken || null);
        Store.setActiveUid(target?.uid || '');
        GM_setValue(STORAGE_KEYS.SWITCH_EVENT, {
          uid: String(target?.uid || ''),
          uname: target?.alias || nav.uname || '',
          face: nav.face || '',
          ts: Date.now(),
        });
      } catch (err) {
        try {
          if (!ownsChange()) throw new Error('登录状态已变化');
          await CookieBridge.restoreAuthCookies(previous.snapshot);
          if (localStorage.getItem('ac_time_value') !== oldToken) setToken(oldToken);
          if (Store.getActiveUid() !== oldUid) Store.setActiveUid(oldUid);
        } catch {
          if (ownsChange()) {
            this.currentNav = null;
            Store.setActiveUid('');
            this.emitChange();
          }
          UIManager.toast('无法确认已恢复原登录状态，请刷新并核对当前账号', 'error');
          return false;
        }
        if (nav.status === 'expired') this.saveVerificationResults([[target, nav]]);
        UIManager.toast(`切换失败，已保留原登录状态：${err.message}`, 'error');
        return false;
      }

      this.currentNav = nav;
      if (!target) {
        this.emitChange();
        UIManager.toast('已清除本地登录凭证，未调用服务端退出接口', 'success');
        setTimeout(() => window.location.reload(), 450);
        return true;
      }
      this.saveVerificationResults([[target, nav]]);
      const name = target.alias || nav.uname;
      if (mode === 'reload') {
        PlayerEngine.saveResumeState();
        UIManager.toast(`已切换至「${name}」，正在刷新续播...`, 'info');
        setTimeout(() => window.location.reload(), 120);
      } else {
        this.syncBilibiliHeaderDom(nav);
        UIManager.toast(`⚡ 已无感切换至「${name}」（视频未中断）`, 'success');
        PlayerEngine.showOsd(`👥 已切至 ${name}`);
      }
      return true;
    },

    syncBilibiliHeaderDom(nav) {
      if (!nav || !nav.face) return;
      try {
        const avatarSelectors = [
          '.header-avatar-wrap img',
          '.bili-header .v-img.bili-avatar-img img',
          '.header-entry-avatar img',
          '.mini-avatar--small img',
          '.bili-avatar-img',
        ];
        document.querySelectorAll(avatarSelectors.join(',')).forEach((img) => {
          if (img.tagName === 'IMG') {
            img.src = nav.face;
            if (img.srcset) img.srcset = '';
          }
        });
        document.querySelectorAll('.bili-header .nickname-item, .avatar-panel-popover .nickname-item').forEach((el) => {
          el.textContent = nav.uname;
        });
      } catch {
        // ignore DOM sync errors
      }
    },

    async clearLocalSessionOnly() {
      if (CookieBridge.isSupported()) await this.captureCurrentAccount({ silent: true });
      return this.changeSession(null);
    },

    saveVerificationResults(results) {
      // 网络请求期间列表可能已被本页或其他标签页修改。只合并仍属于同一会话的校验字段。
      const accounts = Store.getAccounts();
      const counts = { valid: 0, expired: 0, unknown: 0, skipped: 0 };
      for (const [original, nav] of results) {
        const acc = accounts.find((a) => String(a.uid) === String(original.uid));
        if (!acc || AUTH_COOKIE_NAMES.some((name) => acc.cookies?.[name] !== original.cookies?.[name])) {
          counts.skipped++;
          continue;
        }
        if (nav.isLogin && nav.uid === String(acc.uid)) {
          acc.uname = nav.uname || acc.uname;
          acc.face = nav.face || acc.face;
          acc.level = nav.level ?? acc.level;
          acc.vipStatus = nav.vipStatus ?? acc.vipStatus;
          acc.vipLabel = nav.vipLabel || '';
          acc.money = nav.money ?? acc.money;
          acc.status = 'valid';
          acc.updatedAt = Date.now();
        } else {
          acc.status = nav.status === 'expired' ? 'expired' : 'unknown';
        }
        counts[acc.status]++;
      }
      if (results.length > counts.skipped) Store.saveAccounts(accounts);
      this.emitChange();
      return counts;
    },

    async verifyAllAccounts() {
      const accounts = Store.getAccounts();
      if (accounts.length === 0) {
        UIManager.toast('账号库为空，请先保存当前号或扫码添加', 'info');
        return;
      }
      UIManager.toast(`正在检测 ${accounts.length} 个账号登录态...`, 'info');
      const results = [];
      for (const acc of accounts) {
        try {
          results.push([acc, await fetchNavWithCookies(acc.cookies)]);
        } catch {
          results.push([acc, { status: 'unknown' }]);
        }
      }
      const { valid, expired, unknown, skipped } = this.saveVerificationResults(results);
      const summary = [`${valid} 个有效`, expired && `${expired} 个过期`, unknown && `${unknown} 个无法验证`,
        skipped && `${skipped} 个已变更，跳过`].filter(Boolean).join('，');
      UIManager.toast(`校验完成：${summary}`, expired || unknown ? 'warn' : 'success');
    },

    async importManualCookie(cookieStr, alias = '') {
      const parsed = CookieParser.parseManualCookieString(cookieStr);
      if (!parsed.SESSDATA) {
        UIManager.toast('未识别到 SESSDATA，请检查粘贴的 Cookie 格式', 'error');
        return false;
      }
      UIManager.toast('正在验证导入的 Cookie...', 'info');
      let nav, uid;
      try {
        nav = await fetchNavWithCookies(parsed);
        uid = verifiedUid(nav, parsed);
      } catch (err) {
        UIManager.toast(`导入失败：${err.message}`, 'error');
        return false;
      }
      parsed.DedeUserID = uid;
      this.upsertAccount({
        uid,
        uname: nav.uname || `UID_${uid}`,
        alias: alias.trim() || undefined,
        face: nav.face || '',
        level: nav.level ?? 0,
        vipStatus: nav.vipStatus ?? 0,
        vipLabel: nav.vipLabel || '',
        money: nav.money ?? null,
        cookies: parsed,
        status: 'valid',
      });
      UIManager.toast(`导入成功：${alias.trim() || nav.uname || uid}`, 'success');
      return true;
    },

    updateAlias(uid, alias) {
      const accounts = Store.getAccounts();
      const target = accounts.find((a) => String(a.uid) === String(uid));
      if (!target) return;
      target.alias = String(alias || '').trim();
      Store.saveAccounts(accounts);
      this.emitChange();
    },

    deleteAccount(uid) {
      const accounts = Store.getAccounts().filter((a) => String(a.uid) !== String(uid));
      Store.saveAccounts(accounts);
      this.emitChange();
    },

    stopQrLogin() {
      this.qrSession = null;
      if (this.qrPollTimer) {
        clearTimeout(this.qrPollTimer);
        this.qrPollTimer = null;
      }
    },

    async startQrLogin({ onQrReady, onStatus, onSuccess, onError }) {
      this.stopQrLogin();
      const session = {};
      this.qrSession = session;
      const isCurrent = () => this.qrSession === session;
      onStatus('正在向 B 站申请安全登录二维码...', 'loading');

      try {
        const res = await gmRequest({
          url: 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate',
          anonymous: true,
        });
        if (!isCurrent()) return;
        const json = JSON.parse(res.responseText);
        if (!json || json.code !== 0 || !json.data?.url || !json.data?.qrcode_key) {
          throw new Error(json?.message || '获取二维码失败');
        }
        const { url: qrUrl, qrcode_key: qrKey } = json.data;
        const expireAt = Date.now() + 175 * 1000;
        onQrReady(qrUrl, expireAt);
        onStatus('请使用手机 B 站 App 扫码（完全不影响当前已登录账号）', 'waiting');

        const poll = async () => {
          if (!isCurrent()) return;
          let confirmed = false;
          try {
            const pRes = await gmRequest({
              url: `https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(qrKey)}`,
              anonymous: true,
            });
            const pJson = JSON.parse(pRes.responseText);
            const data = pJson?.data || {};
            const code = data.code;

            if (!isCurrent()) return;

            if (code === 0) {
              confirmed = true;
              onStatus('扫码确认成功，正在提取安全凭证并拉取账号信息...', 'loading');
              // 双通道提取 Cookie：优先 Set-Cookie 原始值，再从 data.url 补全
              const fromHeaders = CookieParser.parseSetCookieHeaders(pRes.responseHeaders);
              const fromUrl = CookieParser.parsePollUrlCookies(data.url);
              const mergedCookies = { ...fromUrl, ...fromHeaders };

              if (!mergedCookies.SESSDATA) {
                throw new Error('扫码成功但未能提取到 SESSDATA，请检查油猴权限设置');
              }

              const nav = await fetchNavWithCookies(mergedCookies);
              if (!isCurrent()) return;
              const uid = verifiedUid(nav, mergedCookies);
              mergedCookies.DedeUserID = uid;

              this.upsertAccount({
                uid,
                uname: nav.uname || `UID_${uid}`,
                face: nav.face || '',
                level: nav.level ?? 0,
                vipStatus: nav.vipStatus ?? 0,
                vipLabel: nav.vipLabel || '',
                money: nav.money ?? null,
                cookies: mergedCookies,
                refreshToken: data.refresh_token || '',
              });

              this.stopQrLogin();
              onStatus(`添加成功！已将「${nav.uname || uid}」加入多账号库`, 'success');
              onSuccess({ uid, uname: nav.uname || uid, face: nav.face || '' });
              return;
            }

            if (code === 86038 || Date.now() > expireAt) {
              this.stopQrLogin();
              onStatus('二维码已过期，请点击刷新重新生成', 'expired');
              return;
            }
            if (code === 86090) {
              onStatus('📱 已扫码！请在手机上点击「确认登录」', 'scanned');
            }
          } catch (err) {
            if (!isCurrent()) return;
            if (confirmed || Date.now() > expireAt) {
              this.stopQrLogin();
              onError(confirmed ? err.message : '二维码已超时，请点击刷新重新生成');
              return;
            }
            onStatus(`轮询波动，正在重试：${err.message}`, 'warn');
          }

          if (isCurrent()) {
            this.qrPollTimer = setTimeout(poll, 2000);
          }
        };

        this.qrPollTimer = setTimeout(poll, 1800);
      } catch (err) {
        if (!isCurrent()) return;
        this.stopQrLogin();
        onError(err.message || '生成二维码失败');
      }
    },

    installNativeLogoutGuard() {
      document.addEventListener(
        'click',
        (e) => {
          const settings = Store.getSettings();
          if (!settings.protectNativeLogout) return;
          const target = e.target;
          if (!target || typeof target.closest !== 'function') return;
          // 忽略来自 BiliPulse 自身 Shadow DOM 内部的点击
          if (target.closest('#bilipulse-host')) return;

          const logoutEl = target.closest(
            '.logout-item, [class*="logout-item"], .bili-header .links-item'
          );
          const text = (logoutEl?.textContent || target.textContent || '').trim();
          const looksLikeLogout =
            (logoutEl && /退出登录|退出账号/.test(text)) ||
            (text === '退出登录' && Boolean(target.closest('.bili-header, .v-popover-content, .header-entry-mini')));

          if (!looksLikeLogout) return;
          if (target.dataset?.bpAllowLogout === '1' || logoutEl?.dataset?.bpAllowLogout === '1') {
            return;
          }

          e.preventDefault();
          e.stopImmediatePropagation();
          UIManager.openLogoutGuardModal(logoutEl || target);
        },
        true
      );
    },
  };

  // 只捕获音频的副本，始终保留 <audio> 的原生输出。无需麦克风或第二次下载。
  function bindSpectrum(session, settings) {
    const { audio, panel, events: { signal } } = session;
    const canvas = panel.querySelector('canvas');
    const toggle = panel.querySelector('[data-action="spectrum"]');
    const Context = window.AudioContext || window.webkitAudioContext;
    const capture = audio.captureStream || audio.mozCaptureStream;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const light = settings.glassPerfTier !== 'rich' || reduced;
    const fps = light ? 15 : 30;
    const count = light ? 32 : 48;
    let enabled = typeof settings.listenSpectrum === 'boolean'
      ? settings.listenSpectrum : !reduced && settings.glassPerfTier !== 'minimal';
    let available = !!(Context && capture);
    let visible = !window.IntersectionObserver, graph = null, frame = 0, previous = 0;
    let ctx;
    try { ctx = canvas.getContext('2d'); } catch { /* 浏览器禁用 Canvas */ }
    available = available && !!ctx;
    const update = () => {
      toggle.disabled = !available;
      toggle.title = available ? (enabled ? '关闭实时频谱' : '开启实时频谱') : '当前音源或浏览器不支持频谱，音频正常播放';
      toggle.setAttribute('aria-label', toggle.title);
      toggle.setAttribute('aria-pressed', String(available && enabled));
      canvas.hidden = !enabled || !available;
    };
    const dispose = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      if (!graph) return;
      const { source, stream, context } = graph;
      graph = null;
      if (context) context.onstatechange = null;
      source?.disconnect();
      stream?.getTracks().forEach(track => track.stop());
      context?.close().catch(() => {});
    };
    function unavailable() {
      available = false;
      dispose();
      update();
    }
    function refresh() {
      if (!enabled || !available || signal.aborted || document.hidden || !visible ||
          audio.paused || audio.ended || audio.readyState < 2 || audio.error) {
        dispose();
        return;
      }
      if (graph) return;
      const g = graph = {};
      try {
        g.stream = capture.call(audio);
        if (!g.stream.getAudioTracks().length) return unavailable();
        g.context = new Context({ latencyHint: 'playback' });
        g.source = g.context.createMediaStreamSource(g.stream);
        const analyser = g.context.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.76;
        analyser.minDecibels = -90;
        analyser.maxDecibels = -20;
        g.source.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        const maxBin = Math.min(bins.length, Math.ceil(16000 * analyser.fftSize / g.context.sampleRate));
        const edges = Array.from({ length: count + 1 }, (_, i) =>
          1 + Math.floor((maxBin - 1) * Math.expm1(3 * i / count) / Math.expm1(3)));
        const { width, height } = canvas;
        const gradient = ctx.createLinearGradient(0, 0, width, 0);
        gradient.addColorStop(0, '#ff96ba');
        gradient.addColorStop(0.52, '#c1adff');
        gradient.addColorStop(1, '#68e8fa');
        ctx.fillStyle = gradient;
        const step = width / count;
        const draw = now => {
          if (g !== graph) return;
          frame = requestAnimationFrame(draw);
          if (now - previous < 1000 / fps - 0.5) return;
          previous = now;
          analyser.getByteFrequencyData(bins);
          ctx.clearRect(0, 0, width, height);
          for (let i = 0; i < count; i++) {
            let peak = 0;
            for (let j = edges[i]; j < edges[i + 1]; j++) peak = Math.max(peak, bins[j]);
            const h = Math.max(3, height * peak / 255);
            ctx.fillRect(i * step, (height - h) / 2, step * 0.62, h);
          }
        };
        const ready = () => {
          if (g === graph && !frame && g.context.state === 'running') frame = requestAnimationFrame(draw);
        };
        g.context.onstatechange = ready;
        g.context.resume().then(ready, () => { if (graph === g) unavailable(); });
      } catch { unavailable(); }
    }
    session.spectrum = { unavailable, canAnalyse: () => enabled && available };
    toggle.addEventListener('click', () => {
      enabled = !enabled;
      Store.saveSettings({ listenSpectrum: enabled });
      update();
      if (enabled && !audio.crossOrigin) session.enableSpectrum();
      else refresh();
    }, { signal });
    for (const event of ['playing', 'pause', 'ended', 'emptied', 'waiting', 'error']) {
      audio.addEventListener(event, event === 'waiting' ? dispose : refresh, { signal });
    }
    document.addEventListener('visibilitychange', refresh, { signal });
    const observer = window.IntersectionObserver && new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].isIntersecting;
      refresh();
    });
    observer?.observe(panel);
    signal.addEventListener('abort', () => { observer?.disconnect(); dispose(); }, { once: true });
    update();
  }

  const LISTEN_STYLES = `
    .bp-listen-panel {
      --bpl-tint:#46669b; --accent:#85e4fa;
      position:absolute; inset:0; z-index:100; overflow:hidden; isolation:isolate;
      container-type:size; display:grid; place-items:center; pointer-events:none;
      color:#f8faff; font:14px/1.45 system-ui,sans-serif;
      background:radial-gradient(ellipse at 20% 0%,var(--bpl-tint),transparent 75%),#0a1021;
    }
    .bp-listen-panel .bpl-bg {
      position:absolute; inset:-8%; width:116%; height:116%; object-fit:cover;
      filter:blur(34px); opacity:.32; z-index:-2;
    }
    .bp-listen-panel::before {
      content:""; position:absolute; inset:0; z-index:-1;
      background:linear-gradient(135deg,#0b102447,#0b1024b3);
    }
    .bp-listen-panel audio, .bp-listen-panel [hidden] {display:none!important}
    .bp-listen-panel * {box-sizing:border-box}
    .bp-listen-panel .bpl-card {
      width:min(620px,92%); max-height:calc(100% - 76px); margin-bottom:32px; overflow:auto;
      padding:22px 28px; border:1px solid #ffffff26; border-radius:26px;
      background:linear-gradient(130deg,#22283cde,#101629eb); box-shadow:0 16px 48px #0003;
      pointer-events:auto; color-scheme:dark; scrollbar-width:thin;
    }
    .bp-listen-panel :where(.bpl-top,.bpl-top span,.bpl-info,.bpl-seek,.bpl-controls>div,.bp-listen-sleep,button) {
      display:flex; align-items:center; gap:9px;
    }
    .bp-listen-panel .bpl-top span {margin-right:auto; font-weight:600; color:var(--accent)}
    .bp-listen-panel svg {width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
    .bp-listen-panel button, .bp-listen-panel select {
      cursor:pointer; color:#eef2fc; border:0; background:#ffffff0f; font:500 13px system-ui;
      padding:0 11px; height:32px; border-radius:16px; white-space:nowrap; justify-content:center;
    }
    .bp-listen-panel button:hover,.bp-listen-panel button[aria-pressed=true],.bp-listen-panel button.is-active {background:#76e6ff26;color:var(--accent)}
    .bp-listen-panel button:disabled {opacity:.4;cursor:default}
    .bp-listen-panel :focus-visible {outline:2px solid var(--accent);outline-offset:2px}
    .bp-listen-panel .bpl-info {gap:22px;margin:22px 0 18px}
    .bp-listen-panel .bpl-cover {
      width:142px;aspect-ratio:1;flex:none;display:grid;grid-template:100% / 100%;place-items:center;overflow:hidden;
      background:linear-gradient(145deg,#a85183,#444880 54%,#1f85a2);border-radius:17px;
    }
    .bp-listen-panel .bpl-cover svg {width:44%;height:44%}
    .bp-listen-panel .bpl-cover img {width:100%;height:100%;min-height:0;object-fit:cover}
    .bp-listen-panel .bpl-track {min-width:0;flex:1}
    .bp-listen-panel .bpl-track strong {
      color:white;font:650 20px/1.38 system-ui;overflow:hidden;display:-webkit-box;
      -webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;
    }
    .bp-listen-panel .bpl-track span {display:block;margin-top:6px;color:#bbc6db;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .bp-listen-panel canvas {display:block;width:100%;height:38px;margin-top:14px}
    .bp-listen-panel .bpl-seek {font-size:12px;color:#d0d7e8;font-variant-numeric:tabular-nums}
    .bp-listen-panel input[type=range] {
      appearance:none; cursor:pointer; border:0; margin:0; padding:0; height:24px; min-width:0;
      background:linear-gradient(to right,var(--accent) var(--filled),#ffffff38 var(--filled)) center/100% 4px no-repeat;
      accent-color:var(--accent);
    }
    .bp-listen-panel input::-webkit-slider-thumb {appearance:none;width:12px;height:12px;border-radius:50%;background:white}
    .bp-listen-panel .bpl-seek input {flex:1}
    .bp-listen-panel .bpl-controls {display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin:10px 0 18px}
    .bp-listen-panel .bpl-controls input {width:76px}
    .bp-listen-panel .bpl-controls button {padding:0;width:34px;background:transparent}
    .bp-listen-panel .bpl-controls button:not([data-action=play]):hover {color:var(--accent)}
    .bp-listen-panel .bpl-controls [data-action=play] {background:#effbff;color:#161c31;border-radius:50%;width:50px;height:50px}
    .bp-listen-panel [data-action=play] svg {fill:currentColor;stroke-width:3}
    .bp-listen-panel select {justify-self:end}
    .bp-listen-panel option {background:#171d32}
    .bp-listen-panel .bp-listen-sleep {flex-wrap:wrap;border-top:1px solid #ffffff1a;padding-top:15px;color:#bdc7e1}
    .bp-listen-panel .bp-listen-sleep-status {font-size:12px;color:var(--accent);margin-left:auto}
    @container (max-height:510px), (max-width:580px) {
      .bp-listen-panel .bpl-card {padding:10px 16px;border-radius:18px;width:min(94%,550px);max-height:calc(100% - 54px)}
      .bp-listen-panel .bpl-info {margin:8px 0;gap:12px}
      .bp-listen-panel .bpl-cover {width:78px}
      .bp-listen-panel .bpl-track strong {font-size:16px;-webkit-line-clamp:1}
      .bp-listen-panel .bpl-track span {margin-top:1px;font-size:12px}
      .bp-listen-panel canvas {margin-top:4px;height:24px}
      .bp-listen-panel .bpl-controls {margin:3px 0 6px}
      .bp-listen-panel .bpl-controls [data-action=play] {width:38px;height:38px}
      .bp-listen-panel .bp-listen-sleep {gap:5px;padding-top:5px}
      .bp-listen-panel button,.bp-listen-panel select {font-size:12px;padding:0 7px;height:28px}
    }
    @container (max-width:430px) {
      .bp-listen-panel .bpl-controls input, .bp-listen-panel .bp-listen-sleep svg {display:none}
      .bp-listen-panel .bpl-controls>div {gap:2px}
    }
    @container (max-height:300px) {
      .bp-listen-panel .bpl-cover,.bp-listen-panel .bpl-track span {display:none}
      .bp-listen-panel .bpl-card {max-height:calc(100% - 36px)}
      .bp-listen-panel .bpl-info {margin:3px 0}
      .bp-listen-panel canvas {height:14px}
    }
    .bpx-player-video-area:has(> .bp-listen-panel) .bpx-player-control-wrap {z-index:101}
  `;

  function renderListenPanel(engine, session, data) {
    const { media, panel, audio, events: { signal } } = session;
    const settings = Store.getSettings();
    const paths = {
      play: 'M7 4v16l13-8z', pause: 'M8 5v14M16 5v14',
      back: 'M11 5l-9 7 9 7zM22 5l-9 7 9 7z',
      forward: 'M2 5l9 7-9 7zM13 5l9 7-9 7z',
      volume: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',
      muted: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
      spectrum: 'M2 10v4M7 6v12M12 3v18M17 7v10M22 10v4',
      moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
      video: 'M3 5h18v14H3zM10 9l5 3-5 3z',
      note: 'M9 17V6l11-3v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    };
    const icon = key => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
    const control = (key, label, text = '') => `<button type="button" data-action="${key}" title="${label}" aria-label="${label}">${icon(key)}${text}</button>`;
    panel.className = 'bp-listen-panel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', '听视频');
    panel.innerHTML = `
      <div class="bpl-card">
        <div class="bpl-top"><span>${icon('note')} 听视频</span>${control('spectrum', '实时频谱')}${control('video', '返回视频', '看视频')}</div>
        <div class="bpl-info">
          <div class="bpl-cover">${icon('note')}</div>
          <div class="bpl-track"><strong></strong><span></span><canvas width="864" height="80" aria-hidden="true"></canvas></div>
        </div>
        <div class="bpl-seek"><time>0:00</time><input type="range" min="0" step="0.1" value="0" aria-label="播放进度"><time>0:00</time></div>
        <div class="bpl-controls">
          <div>${control('volume','静音')}<input type="range" min="0" max="1" step="0.01" aria-label="音量"></div>
          <div>${control('back','后退 15 秒')}${control('play','播放')}${control('forward','前进 15 秒')}</div>
          <select aria-label="播放倍速"></select>
        </div>
        <div class="bp-listen-sleep">${icon('moon')}
          ${[15,30,60,0].map(m => `<button type="button" data-sleep="${m}">${m ? m+' 分钟' : '取消定时'}</button>`).join('')}
          <span class="bp-listen-sleep-status"></span>
        </div>
      </div>`;
    const find = selector => panel.querySelector(selector);
    const button = key => find(`[data-action="${key}"]`);
    const on = (el, name, fn) => el.addEventListener(name, fn, { signal });
    const title = find('strong');
    title.textContent = [data.meta?.title || document.querySelector('h1.video-title, .video-title')?.textContent || document.title,
      data.meta?.partTitle].filter(Boolean).join(' · ');
    title.title = title.textContent;
    find('.bpl-track span').textContent = engine.getUploaderInfo().name || 'Bilibili';
    const cover = engine.getCoverUrl();
    if (/^https?:\/\//i.test(cover)) {
      const img = new Image();
      img.alt = '';
      img.decoding = 'async';
      if (settings.glassPerfTier === 'rich') img.crossOrigin = 'anonymous';
      on(img, 'error', () => {
        if (img.crossOrigin) { img.removeAttribute('crossorigin'); img.src = cover; }
      });
      on(img, 'load', () => {
        find('.bpl-cover').replaceChildren(img);
        if (settings.glassPerfTier !== 'rich') return;
        const backdrop = img.cloneNode();
        backdrop.className = 'bpl-bg';
        panel.prepend(backdrop);
        if (!img.crossOrigin) return;
        try {
          const thumbnail = document.createElement('canvas');
          thumbnail.width = thumbnail.height = 1;
          const ctx = thumbnail.getContext('2d');
          ctx.drawImage(img, 0, 0, 1, 1);
          const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
          panel.style.setProperty('--bpl-tint', `rgb(${r},${g},${b})`);
        } catch { /* 无法取色时使用默认背景 */ }
      });
      img.src = cover;
    }
    audio.controls = false;
    audio.hidden = true;
    panel.append(audio);
    const seek = find('.bpl-seek input'), volume = find('.bpl-controls input'), rate = find('select');
    const [elapsed, total] = panel.querySelectorAll('time');
    const fill = el => el.style.setProperty('--filled', (100 * el.value / el.max || 0) + '%');
    let scrubbing = false;
    const showTime = () => {
      if (scrubbing) return;
      const duration = Number.isFinite(audio.duration) ? audio.duration : media.duration;
      seek.disabled = !Number.isFinite(duration) || duration <= 0;
      seek.max = seek.disabled ? 1 : duration;
      seek.value = audio.currentTime;
      fill(seek);
      elapsed.textContent = formatTime(audio.currentTime);
      total.textContent = seek.disabled ? '--:--' : formatTime(duration);
      seek.setAttribute('aria-valuetext', elapsed.textContent + ' / ' + total.textContent);
    };
    const state = (key, svg, label) => {
      const el = button(key);
      el.querySelector('path').setAttribute('d', paths[svg]);
      el.title = label;
      el.setAttribute('aria-label', label);
    };
    const playState = () => state('play', audio.paused ? 'play' : 'pause', audio.paused ? '播放' : '暂停');
    const volumeState = () => {
      volume.value = audio.muted ? 0 : audio.volume;
      fill(volume);
      state('volume', +volume.value ? 'volume' : 'muted', +volume.value ? '静音' : '取消静音');
    };
    const rateState = () => {
      if (![...rate.options].some(opt => Number(opt.value) === audio.playbackRate)) {
        rate.add(new Option(SpeedUtils.format(audio.playbackRate), audio.playbackRate));
      }
      rate.value = audio.playbackRate;
    };
    for (const speed of settings.speedPresets) rate.add(new Option(SpeedUtils.format(speed), speed));
    on(button('play'), 'click', () => {
      if (audio.paused) audio.play().catch(() => { if (!signal.aborted) UIManager.toast('播放失败，请重试', 'warn'); });
      else audio.pause();
    });
    on(button('video'), 'click', () => session.button.click());
    on(button('back'), 'click', () => { audio.currentTime = Math.max(0, audio.currentTime - 15); });
    on(button('forward'), 'click', () => { audio.currentTime = Math.min(audio.duration || media.duration || Infinity, audio.currentTime + 15); });
    // 拖动时只预览，松开后定位一次，避免频繁重发 CDN Range 请求。
    on(seek, 'input', () => {
      scrubbing = true;
      fill(seek);
      elapsed.textContent = formatTime(+seek.value);
      seek.setAttribute('aria-valuetext', elapsed.textContent + ' / ' + total.textContent);
    });
    on(seek, 'change', () => {
      scrubbing = false;
      audio.currentTime = +seek.value;
      showTime();
    });
    for (const event of ['pointercancel', 'blur', 'emptied']) {
      on(event === 'emptied' ? audio : seek, event, () => { scrubbing = false; showTime(); });
    }
    on(volume, 'input', () => {
      media.volume = audio.volume = +volume.value;
      media.muted = audio.muted = !audio.volume;
      volumeState();
    });
    on(button('volume'), 'click', () => {
      if (!audio.volume) { media.volume = audio.volume = 0.5; media.muted = audio.muted = false; }
      else media.muted = audio.muted = !audio.muted;
    });
    on(rate, 'change', () => engine.setSpeed(+rate.value, { showOsd: false }));
    for (const name of ['timeupdate','loadedmetadata','durationchange']) on(audio, name, showTime);
    for (const name of ['play','pause','ended']) on(audio, name, playState);
    on(audio, 'volumechange', volumeState);
    on(audio, 'ratechange', rateState);
    showTime();
    playState();
    volumeState();
    rateState();
    bindSpectrum(session, settings);
  }

  // ============================================================================
  // 7.1 听视频模式混入模块 (ListenMixin · 独立音轨 / 睡眠定时 / 媒体键)
  // ============================================================================
  const ListenMixin = {
    listenAutoContinue: false,
    listenFailedKey: '',
    listenAttemptedKey: '',
    listenSleepTimer: null,
    listenSleepEndAt: 0,
    listenSession: null,
    listenLayout: null,

    attachListenButton(media) {
      const player = media?.closest?.('.bpx-player-container, #bilibili-player');
      const anchor = player?.querySelector('.bpx-player-ctrl-playbackrate, .bpx-player-ctrl-volume');
      const session = this.listenSession;
      if (session && (session.media !== media || !session.button.isConnected || this.listenLayout?.anchor !== anchor || session.key !== UrlCleaner.getVideoKey())) {
        const switchingPart = session.key !== UrlCleaner.getVideoKey();
        this.stopListening(session.media === media, { preserveSleep: switchingPart && this.listenAutoContinue });
      }
      if (this.listenLayout && (!this.listenLayout.button.isConnected || this.listenLayout.anchor !== anchor)) {
        this.listenLayout.observer.disconnect();
        this.listenLayout.button.remove();
        this.listenLayout = null;
      }
      if (!anchor || player.querySelector('.bp-listen')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'bp-listen';
      button.title = '听视频 · 使用独立音轨';
      button.textContent = '听视频';
      button.setAttribute('aria-pressed', 'false');
      button.onclick = e => {
        e.stopPropagation();
        if (this.listenSession) {
          this.listenAutoContinue = false;
          this.listenFailedKey = '';
          this.listenAttemptedKey = '';
          this.stopListening(true);
        } else {
          this.listenFailedKey = '';
          this.listenAttemptedKey = '';
          this.startListening(player, button, this.getMediaElement());
        }
      };
      anchor.before(button);
      // 倍速文字可能在控件内偏上，按实际文本中心对齐，适应全屏和宽屏。
      const label = anchor.querySelector('.bpx-player-ctrl-playbackrate-result');
      const center = el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rect = range.getBoundingClientRect();
        return rect.height ? rect.top + rect.height / 2 : null;
      };
      let offset = 0;
      const observer = new ResizeObserver(() => {
        if (!button.isConnected || !anchor.offsetHeight) return;
        const ref = label || anchor;
        const font = getComputedStyle(ref);
        button.style.fontFamily = font.fontFamily;
        button.style.fontSize = font.fontSize;
        button.style.fontWeight = font.fontWeight;
        button.style.height = anchor.offsetHeight + 'px';
        const box = anchor.getBoundingClientRect();
        const target = (label && center(label)) ?? (box.top + box.height / 2);
        const actual = center(button);
        if (actual === null) return;
        offset = Math.round(offset + target - actual);
        button.style.translate = '0 ' + offset + 'px';
      });
      observer.observe(anchor);
      observer.observe(button);
      if (label) observer.observe(label);
      this.listenLayout = { button, anchor, observer };
    },

    clearListenSleepTimer() {
      if (this.listenSleepTimer) {
        clearInterval(this.listenSleepTimer);
        this.listenSleepTimer = null;
      }
      this.listenSleepEndAt = 0;
    },

    startListenSleepTicker(panel, activeMin = 0) {
      if (this.listenSleepTimer) {
        clearInterval(this.listenSleepTimer);
        this.listenSleepTimer = null;
      }
      const statusEl = panel?.querySelector?.('.bp-listen-sleep-status');
      const updateButtons = (min) => {
        panel?.querySelectorAll?.('[data-sleep]').forEach((btn) => {
          btn.classList.toggle('is-active', activeMin > 0 && Number(btn.dataset.sleep) === min);
        });
      };
      if (!this.listenSleepEndAt || this.listenSleepEndAt <= Date.now()) {
        this.listenSleepEndAt = 0;
        if (statusEl) statusEl.textContent = '';
        updateButtons(0);
        return;
      }
      updateButtons(activeMin);
      const tick = () => {
        const rem = Math.max(0, Math.ceil((this.listenSleepEndAt - Date.now()) / 1000));
        if (rem <= 0) {
          this.clearListenSleepTimer();
          if (statusEl) statusEl.textContent = '⏰ 定时已到，已暂停播放';
          updateButtons(0);
          this.listenSession?.audio?.pause();
          UIManager.toast('⏰ 听视频睡眠定时已到，已自动暂停', 'info');
          return;
        }
        if (statusEl) statusEl.textContent = `⏰ ${formatTime(rem)} 后暂停`;
      };
      tick();
      this.listenSleepTimer = setInterval(tick, 1000);
    },

    setListenSleepTimer(minutes, panel) {
      this.clearListenSleepTimer();
      if (!minutes || minutes <= 0) {
        this.startListenSleepTicker(panel, 0);
        return;
      }
      this.listenSleepEndAt = Date.now() + minutes * 60 * 1000;
      this.startListenSleepTicker(panel, minutes);
    },

    setupListenMediaSession(audio, media) {
      const ms = globalThis.navigator?.mediaSession;
      if (!ms) return;
      try {
        if (typeof globalThis.MediaMetadata === 'function') {
          const title = (document.querySelector('h1.video-title, .video-title')?.textContent || document.title).trim();
          const { name } = this.getUploaderInfo();
          const cover = this.getCoverUrl();
          ms.metadata = new globalThis.MediaMetadata({
            title,
            artist: name || 'Bilibili',
            album: 'BiliPulse 听视频',
            artwork: cover ? [{ src: cover }] : [],
          });
        }
        ms.setActionHandler('play', () => audio.play?.().catch(() => {}));
        ms.setActionHandler('pause', () => audio.pause?.());
        ms.setActionHandler('seekbackward', (d) => {
          audio.currentTime = Math.max(0, audio.currentTime - (d?.seekOffset || 10));
        });
        ms.setActionHandler('seekforward', (d) => {
          audio.currentTime = Math.min(audio.duration || media?.duration || Infinity, audio.currentTime + (d?.seekOffset || 10));
        });
        ms.setActionHandler('seekto', (d) => {
          if (typeof d?.seekTime === 'number') audio.currentTime = d.seekTime;
        });
      } catch {
        // ignore unsupported mediaSession actions
      }
    },

    clearListenMediaSession() {
      const ms = globalThis.navigator?.mediaSession;
      if (!ms) return;
      for (const action of ['play', 'pause', 'seekbackward', 'seekforward', 'seekto']) {
        try { ms.setActionHandler(action, null); } catch {}
      }
    },

    stopListening(restore, { preserveSleep = false } = {}) {
      const session = this.listenSession;
      if (!session) return;
      this.listenSession = null;
      if (preserveSleep && this.listenSleepEndAt > Date.now()) {
        if (this.listenSleepTimer) {
          clearInterval(this.listenSleepTimer);
          this.listenSleepTimer = null;
        }
      } else {
        this.clearListenSleepTimer();
      }
      this.clearListenMediaSession();
      const { media, button, audio, panel, events, key, active } = session;
      events.abort();
      button.textContent = '听视频';
      button.setAttribute('aria-pressed', 'false');
      const time = audio.readyState ? audio.currentTime : session.position;
      const resume = !audio.paused || session.starting || session.playing;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      panel.remove();
      if (restore && active && media.isConnected && key === UrlCleaner.getVideoKey()) {
        if (Number.isFinite(time)) media.currentTime = time;
        if (resume && media.paused) media.play()?.catch(() => UIManager.toast('请点击播放继续观看', 'info'));
      }
    },

    async startListening(player, button, media) {
      if (!media || !player.contains(media)) return;
      const audio = document.createElement('audio');
      const panel = document.createElement('div');
      const events = new AbortController();
      const options = { signal: events.signal };
      const session = { media, button, audio, panel, events, key: UrlCleaner.getVideoKey() };
      this.listenSession = session;
      button.textContent = '取消';
      const current = () => this.listenSession === session && media.isConnected && session.key === UrlCleaner.getVideoKey();
      const fail = () => {
        if (!current()) return;
        this.listenAutoContinue = false;
        this.listenFailedKey = session.key;
        this.stopListening(true);
        UIManager.toast('独立音轨不可用，已返回视频', 'warn');
      };
      try {
        const data = await MediaDownloader.resolveCurrentVideo();
        if (!current()) return;
        const track = data?.audios.find(a => a.ext === 'm4a' && a.id !== 30250);
        if (!track?.urls.length) return fail();
        renderListenPanel(this, session, data);
        panel.querySelectorAll('[data-sleep]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const min = Number(btn.dataset.sleep) || 0;
            this.setListenSleepTimer(min, panel);
            if (min > 0) UIManager.toast(`⏰ 已设定 ${min} 分钟后自动暂停`, 'success');
          });
        });
        for (const type of ['click', 'dblclick', 'keydown', 'pointerdown']) {
          panel.addEventListener(type, e => e.stopPropagation());
        }
        const sync = () => {
          audio.playbackRate = media.playbackRate;
          audio.volume = media.volume;
          audio.muted = media.muted;
        };
        const urls = [...new Set(track.urls.filter(Boolean))];
        // 仅可读的跨域响应才能提供真实频谱。失败时同一地址退回普通播放。
        let analysing = session.spectrum.canAnalyse();
        let index = 0;
        let generation = 0;
        let timeout;
        let retryDelayTimer;
        session.position = media.currentTime;
        const retry = (withBackoff = false) => {
          if (!current()) return;
          clearTimeout(timeout);
          clearTimeout(retryDelayTimer);
          if (session.active && audio.readyState > 0) session.position = audio.currentTime;
          if (session.playing) session.starting = true;
          if (analysing) {
            analysing = false;
            loadTrack();
            return;
          }
          if (++index >= urls.length) return fail();
          analysing = session.spectrum.canAnalyse();
          if (withBackoff) retryDelayTimer = setTimeout(loadTrack, 120);
          else loadTrack();
        };
        const loadTrack = () => {
          if (!current()) return;
          const token = ++generation;
          if (analysing) audio.crossOrigin = 'anonymous';
          else audio.removeAttribute('crossorigin');
          timeout = setTimeout(() => retry(false), 15000);
          audio.onloadedmetadata = async () => {
            if (!current() || token !== generation) return;
            try {
              if (!analysing && session.spectrum.canAnalyse()) session.spectrum.unavailable();
              sync();
              audio.currentTime = session.active ? session.position : media.currentTime;
              if (!session.active) {
                session.position = media.currentTime;
                session.starting = !media.paused;
                session.active = true;
                this.listenAutoContinue = true;
                this.listenFailedKey = '';
                this.listenAttemptedKey = session.key;
                media.pause();
                (player.querySelector('.bpx-player-video-area') || player).append(panel);
                if (this.listenSleepEndAt > Date.now()) {
                  this.startListenSleepTicker(panel, 0);
                }
                button.textContent = '看视频';
                button.setAttribute('aria-pressed', 'true');
                this.setupListenMediaSession(audio, media);
                media.addEventListener('play', () => {
                  this.listenAutoContinue = false;
                  this.stopListening(true);
                }, options);
                media.addEventListener('ratechange', sync, options);
                media.addEventListener('volumechange', sync, options);
                media.addEventListener('seeking', () => { audio.currentTime = media.currentTime; }, options);
              }
              if (session.starting || session.playing) await audio.play();
              if (!current() || token !== generation) return;
              session.starting = false;
              clearTimeout(timeout);
            } catch {
              if (token === generation && !audio.error) fail();
            }
          };
          audio.src = urls[index];
        };
        session.enableSpectrum = () => {
          if (analysing || !current() || !session.active) return;
          session.position = audio.currentTime;
          session.starting = !audio.paused;
          clearTimeout(timeout);
          clearTimeout(retryDelayTimer);
          analysing = true;
          loadTrack();
        };
        events.signal.addEventListener('abort', () => {
          clearTimeout(timeout);
          clearTimeout(retryDelayTimer);
          audio.onloadedmetadata = null;
        });
        audio.addEventListener('play', () => { session.playing = true; }, options);
        audio.addEventListener('pause', () => { if (!audio.error) session.playing = false; }, options);
        audio.addEventListener('timeupdate', () => {
          if (audio.readyState > 0) session.position = audio.currentTime;
        }, options);
        audio.addEventListener('error', () => retry(true), options);
        if (!urls.length) return fail();
        loadTrack();
      } catch { fail(); }
    },
  };

  // ============================================================================
  // 7. 播放器全能增强引擎 (自定义倍速 + A-B复读 + 截图 + 变换滤镜 + 300%音量 + 书签)
  // ============================================================================
  const PlayerEngine = {
    activeSpeed: 1.0,
    lastCustomSpeed: 2.0,
    isSprinting: false,
    sprintRate: 1.0,
    sprintTimer: null,
    sprintKeyDown: '',
    nativeMenuBinding: null,
    suppressRateEventUntil: 0,

    // A-B 复读状态
    abLoop: {
      a: null,
      b: null,
      enabled: false,
    },

    // 画面变换与滤镜状态
    visual: {
      mirror: false,
      rotate: 0, // 0, 90, 180, 270
      brightness: 100,
      contrast: 100,
      saturate: 100,
      warm: 0, // 0 ~ 50 护眼暖色
    },

    // 音量增强器状态
    audioGain: {
      level: 100, // 100 ~ 300 (%)
      ctx: null,
      sourceMap: new WeakMap(),
      gainMap: new WeakMap(),
    },

    boundMedia: null,
    lastUrl: '',
    autoScreenDoneForUrl: '',
    autoQualityDoneForUrl: '',
    ...ListenMixin,
    onSpeedChange: null,
    onVideoContextChange: null,

    init() {
      this.lastUrl = window.location.href;
      const settings = Store.getSettings();
      this.activeSpeed = SpeedUtils.clamp(settings.currentSpeed);
      this.lastCustomSpeed = SpeedUtils.clamp(settings.lastCustomSpeed || 2.0);
      if (this.lastCustomSpeed === 1.0) this.lastCustomSpeed = 2.0;

      this.hookHistoryNavigation();
      this.installHotkeys();
      this.installWheelVolume();
      this.startObserver();
      this.tryRestoreResumeState();
    },

    getMediaElement() {
      return (
        document.querySelector('#bilibili-player bwp-video') ||
        document.querySelector('#bilibili-player video') ||
        document.querySelector('.bpx-player-video-wrap bwp-video') ||
        document.querySelector('.bpx-player-video-wrap video') ||
        document.querySelector('bwp-video') ||
        document.querySelector('video')
      );
    },

    getPlayerContainer() {
      return (
        document.querySelector('.bpx-player-container') ||
        document.querySelector('#bilibili-player')
      );
    },

    isVideoPage() {
      const p = window.location.pathname;
      return (
        p.startsWith('/video/') ||
        p.startsWith('/bangumi/play/') ||
        p.startsWith('/list/') ||
        p.startsWith('/cheese/play/') ||
        p.startsWith('/medialist/play/') ||
        Boolean(this.getMediaElement())
      );
    },

    getUploaderInfo() {
      try {
        const st = window.__INITIAL_STATE__;
        const mid = st?.videoData?.owner?.mid || st?.upData?.mid || '';
        const name = st?.videoData?.owner?.name || st?.upData?.name || '';
        if (mid) return { mid: String(mid), name: String(name || '') };
        const link = document.querySelector('.up-info-container .up-name, .up-name[href*="space.bilibili.com/"]');
        const href = link?.getAttribute('href') || '';
        const m = href.match(/space\.bilibili\.com\/(\d+)/);
        if (m) return { mid: m[1], name: (link?.textContent || '').trim() };
      } catch {
        // ignore
      }
      return { mid: '', name: '' };
    },

    getTargetInitialSpeed() {
      const settings = Store.getSettings();
      if (settings.speedRememberMode === 'per_video') {
        const key = UrlCleaner.getVideoKey();
        const saved = Store.getVideoSpeed(key);
        return saved !== null ? saved : 1.0;
      }
      if (settings.speedRememberMode === 'per_uploader') {
        const { mid } = this.getUploaderInfo();
        const saved = Store.getUploaderSpeed(mid);
        return saved !== null ? saved : SpeedUtils.clamp(settings.currentSpeed);
      }
      if (settings.speedRememberMode === 'global') {
        return SpeedUtils.clamp(settings.currentSpeed);
      }
      return SpeedUtils.clamp(this.activeSpeed);
    },

    listenSession: null,

    tickAttach() {
      if (window.location.href !== this.lastUrl) {
        this.lastUrl = window.location.href;
        this.onRouteChanged();
      }

      const media = this.getMediaElement();
      if (media && media !== this.boundMedia) {
        this.bindMedia(media);
      }

      // 注入原生倍速菜单
      const settings = Store.getSettings();
      this.injectNativeRateMenu(settings);
      this.attachListenButton(media);

      // 维持当前目标倍速（防止 B 站内部偶发回退到 1.0）
      if (media && !this.isSprinting) {
        const curRate = Number(media.playbackRate);
        if (Number.isFinite(curRate) && Math.abs(curRate - this.activeSpeed) > 0.01) {
          this.applyRateToMedia(media, this.activeSpeed);
        }
      }

      // 自动宽屏 / 网页全屏 / 自动最高画质
      this.applyAutoScreenMode();
      this.applyAutoBestQuality();

      // 切分 P / 下一集后自动延续听视频模式（单次失败后停用自动续播，防止无限重试）
      if (this.listenAutoContinue && !this.listenSession && media && this.listenLayout?.button?.isConnected) {
        const curKey = UrlCleaner.getVideoKey();
        if (this.listenFailedKey !== curKey && this.listenAttemptedKey !== curKey) {
          this.listenAttemptedKey = curKey;
          const player = this.getPlayerContainer();
          if (player) this.startListening(player, this.listenLayout.button, media);
        }
      }
    },

    onRouteChanged() {
      this.stopSprint();
      // 切视频 / 切 P 时重置 A-B 复读点
      this.abLoop = { a: null, b: null, enabled: false };
      this.autoScreenDoneForUrl = '';
      this.autoQualityDoneForUrl = '';
      this.activeSpeed = this.getTargetInitialSpeed();

      const media = this.getMediaElement();
      if (media) {
        this.applyRateToMedia(media, this.activeSpeed);
      }
      this.syncNativeRateDisplay(this.activeSpeed);
      PageEnhancer.syncKeywordObserver?.();
      if (typeof this.onVideoContextChange === 'function') {
        this.onVideoContextChange();
      }
      if (typeof this.onSpeedChange === 'function') {
        this.onSpeedChange(this.activeSpeed);
      }
    },

    bindMedia(media) {
      if (this.boundMedia) this.stopSprint();
      this.boundMedia = media;
      const targetSpeed = this.getTargetInitialSpeed();
      this.activeSpeed = targetSpeed;

      const enforceSpeed = () => {
        if (this.isSprinting) return;
        const desired = this.activeSpeed;
        if (Math.abs(Number(media.playbackRate) - desired) > 0.01) {
          this.applyRateToMedia(media, desired);
        }
      };

      media.addEventListener('loadedmetadata', () => {
        enforceSpeed();
        this.applyVisualTransform();
        if (this.audioGain.level > 100) {
          this.setVolumeBoost(this.audioGain.level, true);
        }
      });

      media.addEventListener('play', () => {
        setTimeout(enforceSpeed, 60);
      });

      media.addEventListener('ratechange', () => {
        if (Date.now() < this.suppressRateEventUntil || this.isSprinting) return;
        const newRate = SpeedUtils.clamp(media.playbackRate);
        // 如果媒体刚加载前 1.2 秒被 B 站重置为 1.0，则恢复用户倍速；否则同步外部调整
        if (newRate === 1.0 && this.activeSpeed !== 1.0 && media.readyState < 3) {
          this.applyRateToMedia(media, this.activeSpeed);
          return;
        }
        if (Math.abs(newRate - this.activeSpeed) > 0.01) {
          this.activeSpeed = newRate;
          if (newRate !== 1.0) this.lastCustomSpeed = newRate;
          this.persistSpeed(newRate);
          this.syncNativeRateDisplay(newRate);
          if (typeof this.onSpeedChange === 'function') {
            this.onSpeedChange(newRate);
          }
        }
      });

      media.addEventListener('timeupdate', () => {
        if (!this.abLoop.enabled) return;
        if (this.abLoop.a !== null && this.abLoop.b !== null && this.abLoop.b > this.abLoop.a + 0.15) {
          if (media.currentTime >= this.abLoop.b || media.currentTime < this.abLoop.a - 0.3) {
            media.currentTime = this.abLoop.a;
          }
        }
      });

      enforceSpeed();
      this.applyVisualTransform();
      if (typeof this.onVideoContextChange === 'function') {
        this.onVideoContextChange();
      }
    },

    applyRateToMedia(media, rate) {
      if (!media) return;
      const safe = SpeedUtils.clamp(rate);
      this.suppressRateEventUntil = Date.now() + 260;
      try {
        media.playbackRate = safe;
        if ('defaultPlaybackRate' in media) {
          media.defaultPlaybackRate = safe;
        }
      } catch {
        // ignore
      }
    },

    persistSpeed(rate) {
      const settings = Store.getSettings();
      if (settings.speedRememberMode === 'global') {
        Store.saveSettings({
          currentSpeed: rate,
          lastCustomSpeed: rate !== 1.0 ? rate : this.lastCustomSpeed,
        });
      } else if (settings.speedRememberMode === 'per_video') {
        Store.setVideoSpeed(UrlCleaner.getVideoKey(), rate);
        if (rate !== 1.0) Store.saveSettings({ lastCustomSpeed: rate });
      } else if (settings.speedRememberMode === 'per_uploader') {
        const { mid } = this.getUploaderInfo();
        if (mid) {
          Store.setUploaderSpeed(mid, rate);
        } else {
          Store.saveSettings({ currentSpeed: rate });
        }
        if (rate !== 1.0) Store.saveSettings({ lastCustomSpeed: rate });
      }
    },

    setSpeed(rate, { showOsd = true, persist = true } = {}) {
      const safe = SpeedUtils.clamp(rate);
      this.activeSpeed = safe;
      if (safe !== 1.0) {
        this.lastCustomSpeed = safe;
      }
      const media = this.getMediaElement();
      if (media) {
        this.applyRateToMedia(media, safe);
      }
      if (persist) {
        this.persistSpeed(safe);
      }
      this.syncNativeRateDisplay(safe);
      if (showOsd) {
        this.showOsd(`⚡ 倍速 ${SpeedUtils.format(safe)}`);
      }
      if (typeof this.onSpeedChange === 'function') {
        this.onSpeedChange(safe);
      }
    },

    stepSpeed(delta) {
      const next = SpeedUtils.clamp(this.activeSpeed + delta);
      this.setSpeed(next);
    },

    toggleNormalAndCustomSpeed() {
      if (Math.abs(this.activeSpeed - 1.0) > 0.01) {
        this.lastCustomSpeed = this.activeSpeed;
        this.setSpeed(1.0);
      } else {
        const target = this.lastCustomSpeed && this.lastCustomSpeed !== 1.0 ? this.lastCustomSpeed : 2.0;
        this.setSpeed(target);
      }
    },

    resetNativeRateMenu() {
      const binding = this.nativeMenuBinding;
      if (!binding) return;
      this.nativeMenuBinding = null;
      const { menu, items, onNativeClick } = binding;
      menu.querySelectorAll('li[data-bp-custom="1"]').forEach((el) => el.remove());
      for (const { li, display } of items) {
        li.removeEventListener('click', onNativeClick);
        li.style.display = display;
        if (li.parentNode === menu) menu.appendChild(li);
      }
    },

    injectNativeRateMenu(settings = Store.getSettings()) {
      const menu = settings.injectNativeRateMenu && document.querySelector('.bpx-player-ctrl-playbackrate-menu');
      if (!menu) {
        this.resetNativeRateMenu();
        return;
      }
      const presets = settings.speedPresets;
      const signature = presets.join(',');
      const binding = this.nativeMenuBinding;
      if (binding?.menu === menu && binding.signature === signature &&
          binding.items.every(({ li }) => menu.contains(li))) {
        this.syncNativeRateDisplay(this.activeSpeed);
        return;
      }

      this.resetNativeRateMenu();
      const onNativeClick = (e) => {
        const rate = Number(e.currentTarget.getAttribute('data-value'));
        setTimeout(() => {
          if (this.nativeMenuBinding?.onNativeClick === onNativeClick) this.setSpeed(rate, { showOsd: false });
        }, 15);
      };
      const items = [];
      const existingMap = new Map();
      menu.querySelectorAll('.bpx-player-ctrl-playbackrate-menu-item').forEach((li) => {
        const rate = parseFloat(li.getAttribute('data-value'));
        if (!Number.isFinite(rate)) return;
        items.push({ li, display: li.style.display });
        existingMap.set(rate, li);
        if (!presets.includes(rate)) li.style.display = 'none';
      });
      this.nativeMenuBinding = { menu, signature, items, onNativeClick };
      const descPresets = [...presets].sort((a, b) => b - a);

      for (const rate of descPresets) {
        let li = existingMap.get(rate);
        if (!li) {
          li = document.createElement('li');
          li.className = 'bpx-player-ctrl-playbackrate-menu-item';
          li.setAttribute('data-value', String(rate));
          li.setAttribute('data-bp-custom', '1');
          li.textContent = SpeedUtils.format(rate);
          li.addEventListener(
            'click',
            (e) => {
              e.stopImmediatePropagation();
              e.preventDefault();
              this.setSpeed(rate);
            },
            true
          );
        } else {
          li.style.display = '';
          li.addEventListener('click', onNativeClick);
        }
        menu.appendChild(li);
      }

      this.syncNativeRateDisplay(this.activeSpeed);
    },

    syncNativeRateDisplay(rate) {
      if (!this.nativeMenuBinding) return;
      const safe = SpeedUtils.clamp(this.isSprinting ? this.sprintRate : rate);
      const label = document.querySelector('.bpx-player-ctrl-playbackrate-result');
      const text = safe === 1.0 ? '倍速' : SpeedUtils.format(safe);
      // 重写相同文本也会触发 childList 观察器，导致每帧再次注入。
      if (label && label.textContent !== text) label.textContent = text;
      const { menu } = this.nativeMenuBinding;
      menu.querySelectorAll('.bpx-player-ctrl-playbackrate-menu-item').forEach((li) => {
        const val = parseFloat(li.getAttribute('data-value'));
        li.classList.toggle('bpx-state-active', Math.abs(val - safe) < 0.01);
      });
    },

    // A-B 区间复读
    setLoopPointA() {
      const media = this.getMediaElement();
      if (!media) return UIManager.toast('当前页面未检测到视频', 'warn');
      this.abLoop.a = media.currentTime;
      if (this.abLoop.b !== null && this.abLoop.b <= this.abLoop.a) {
        this.abLoop.b = null;
        this.abLoop.enabled = false;
      }
      this.showOsd(`🅰️ 起点 ${formatTime(this.abLoop.a)}`);
      this.onVideoContextChange?.();
    },

    setLoopPointB() {
      const media = this.getMediaElement();
      if (!media) return UIManager.toast('当前页面未检测到视频', 'warn');
      if (this.abLoop.a === null) {
        this.abLoop.a = 0;
      }
      if (media.currentTime <= this.abLoop.a + 0.2) {
        return UIManager.toast('终点 B 必须晚于起点 A', 'warn');
      }
      this.abLoop.b = media.currentTime;
      this.abLoop.enabled = true;
      media.currentTime = this.abLoop.a;
      this.showOsd(`🔁 A-B 循环 ${formatTime(this.abLoop.a)} → ${formatTime(this.abLoop.b)}`);
      this.onVideoContextChange?.();
    },

    toggleAbLoop() {
      if (this.abLoop.a === null || this.abLoop.b === null) {
        return UIManager.toast('请先设置起点 A 和终点 B', 'info');
      }
      this.abLoop.enabled = !this.abLoop.enabled;
      this.showOsd(this.abLoop.enabled ? '🔁 A-B 循环已开启' : '⏹️ A-B 循环已暂停');
      this.onVideoContextChange?.();
    },

    clearAbLoop() {
      this.abLoop = { a: null, b: null, enabled: false };
      this.showOsd('🧹 已清除 A-B 循环');
      this.onVideoContextChange?.();
    },

    // 画面镜像 / 旋转 / 滤镜
    applyVisualTransform() {
      const wrap =
        document.querySelector('.bpx-player-video-wrap') ||
        this.getMediaElement()?.parentElement;
      if (!wrap) return;

      const { mirror, rotate, brightness, contrast, saturate, warm } = this.visual;
      const transforms = [];
      if (mirror) transforms.push('scaleX(-1)');
      if (rotate !== 0) {
        transforms.push(`rotate(${rotate}deg)`);
        if (rotate === 90 || rotate === 270) {
          // 旋转 90/270 度时自动微调缩放，避免画面裁切过多
          const rect = wrap.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const scale = Math.min(rect.width, rect.height) / Math.max(rect.width, rect.height);
            transforms.push(`scale(${scale.toFixed(3)})`);
          }
        }
      }

      const filters = [];
      if (brightness !== 100) filters.push(`brightness(${brightness}%)`);
      if (contrast !== 100) filters.push(`contrast(${contrast}%)`);
      if (saturate !== 100) filters.push(`saturate(${saturate}%)`);
      if (warm > 0) filters.push(`sepia(${warm}%)`);

      wrap.style.transform = transforms.join(' ');
      wrap.style.filter = filters.join(' ');
      wrap.style.transition = 'transform 0.2s ease, filter 0.15s ease';
    },

    resetVisual() {
      this.visual = { mirror: false, rotate: 0, brightness: 100, contrast: 100, saturate: 100, warm: 0 };
      this.applyVisualTransform();
      this.showOsd('🎨 已重置画面效果');
      this.onVideoContextChange?.();
    },

    // 音量增强器 (100% ~ 300%，仅在 >100% 时按需挂载 Web Audio GainNode)
    setVolumeBoost(percent, silent = false) {
      const val = Math.max(100, Math.min(300, Math.round(Number(percent) || 100)));
      this.audioGain.level = val;
      const media = this.getMediaElement();
      if (!media || !(media instanceof HTMLMediaElement)) {
        if (!silent && val > 100) {
          UIManager.toast('当前播放器为 WASM 模式 (bwp-video)，暂不支持 WebAudio 音量放大，请在播放设置中切换 AVC/HEVC 编码', 'warn');
        }
        return;
      }

      if (val === 100 && !this.audioGain.gainMap.has(media)) {
        return;
      }

      try {
        if (!this.audioGain.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          this.audioGain.ctx = new AudioCtx();
        }
        if (this.audioGain.ctx.state === 'suspended') {
          this.audioGain.ctx.resume();
        }
        let gainNode = this.audioGain.gainMap.get(media);
        if (!gainNode) {
          const source = this.audioGain.ctx.createMediaElementSource(media);
          gainNode = this.audioGain.ctx.createGain();
          source.connect(gainNode);
          gainNode.connect(this.audioGain.ctx.destination);
          this.audioGain.sourceMap.set(media, source);
          this.audioGain.gainMap.set(media, gainNode);
        }
        gainNode.gain.value = val / 100;
        if (!silent) {
          this.showOsd(`🔊 音量增益 ${val}%`);
        }
      } catch (err) {
        if (!silent) {
          UIManager.toast(`音量增强启动失败：${err.message}`, 'warn');
        }
      }
    },

    // 高清原画截图 (兼容 <video> 与 <bwp-video> canvas)
    async takeScreenshot({ copyToClipboard = false } = {}) {
      const media = this.getMediaElement();
      const canvas = document.createElement('canvas');
      let width = 0;
      let height = 0;
      let source = null;

      if (media instanceof HTMLVideoElement && media.videoWidth > 0 && media.videoHeight > 0) {
        width = media.videoWidth;
        height = media.videoHeight;
        source = media;
      } else {
        const bwpCanvas =
          document.querySelector('.bpx-player-video-wrap canvas') ||
          document.querySelector('#bilibili-player canvas');
        if (bwpCanvas && bwpCanvas.width > 0 && bwpCanvas.height > 0) {
          width = bwpCanvas.width;
          height = bwpCanvas.height;
          source = bwpCanvas;
        }
      }

      if (!source) {
        UIManager.toast('未捕获到有效视频画面，请确认视频已开始播放', 'warn');
        return;
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      try {
        ctx.drawImage(source, 0, 0, width, height);
      } catch (err) {
        UIManager.toast(`截图失败（受画布跨域限制）：${err.message}`, 'error');
        return;
      }

      const title = sanitizeFilename(
        document.querySelector('h1.video-title, .video-title, .mediainfo_mediaTitle__Zyiqh')?.textContent ||
          document.title.replace(/_哔哩哔哩_bilibili$/i, '')
      );
      const timeTag = formatTime(media?.currentTime || 0).replace(/:/g, '-');
      const filename = `${title}_${timeTag}.png`;

      if (copyToClipboard && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        canvas.toBlob(async (blob) => {
          if (!blob) return UIManager.toast('生成图片失败', 'error');
          try {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            this.showOsd(`📋 截图已复制 (${width}×${height})`);
            UIManager.toast(`高清截图 (${width}×${height}) 已复制到剪贴板`, 'success');
          } catch {
            // 剪贴板不可用时自动退化为下载
            this.downloadCanvas(canvas, filename);
            UIManager.toast('剪贴板受限，已自动改为下载 PNG 原图', 'info');
          }
        }, 'image/png');
      } else {
        this.downloadCanvas(canvas, filename);
        this.showOsd(`📸 截图已保存 (${width}×${height})`);
        UIManager.toast(`已下载高清原图：${filename}`, 'success');
      }
    },

    downloadCanvas(canvas, filename) {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    },

    // 提取高清封面图
    getCoverUrl() {
      try {
        const state = window.__INITIAL_STATE__;
        const pic =
          state?.videoData?.pic ||
          state?.mediaInfo?.cover ||
          state?.epInfo?.cover ||
          document.querySelector('meta[property="og:image"]')?.content ||
          document.querySelector('meta[itemprop="image"]')?.content ||
          '';
        if (!pic) return '';
        return pic.startsWith('//') ? `https:${pic}` : pic.replace(/^http:/, 'https:');
      } catch {
        return '';
      }
    },

    // 书签系统
    addBookmark(note = '') {
      const media = this.getMediaElement();
      if (!media) return UIManager.toast('当前页面未检测到视频', 'warn');
      const key = UrlCleaner.getVideoKey();
      const list = Store.getBookmarks(key);
      const time = Math.floor(media.currentTime * 10) / 10;
      list.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        time,
        note: note.trim() || `精彩瞬间 @ ${formatTime(time)}`,
      });
      Store.saveBookmarks(key, list);
      this.showOsd(`📌 已标记 ${formatTime(time)}`);
      UIManager.toast(`已添加时间书签 ${formatTime(time)}`, 'success');
      this.onVideoContextChange?.();
    },

    seekTo(sec) {
      const media = this.getMediaElement();
      if (!media) return;
      media.currentTime = Math.max(0, Number(sec) || 0);
      this.showOsd(`⏩ 空降 ${formatTime(sec)}`);
    },

    // 自动宽屏 / 网页全屏
    applyAutoScreenMode() {
      const settings = Store.getSettings();
      const targetMode = settings.autoScreenMode;
      if (!targetMode || targetMode === 'none') return;
      if (this.autoScreenDoneForUrl === window.location.href) return;

      const container = this.getPlayerContainer();
      if (!container) return;
      const curScreen = container.getAttribute('data-screen');
      if (!curScreen) return;

      if (targetMode === 'wide') {
        const btn = document.querySelector('.bpx-player-ctrl-wide');
        if (btn && curScreen === 'normal') {
          btn.click();
          this.autoScreenDoneForUrl = window.location.href;
        } else if (curScreen === 'wide') {
          this.autoScreenDoneForUrl = window.location.href;
        }
      } else if (targetMode === 'web') {
        const btn = document.querySelector('.bpx-player-ctrl-web');
        if (btn && (curScreen === 'normal' || curScreen === 'wide')) {
          btn.click();
          this.autoScreenDoneForUrl = window.location.href;
        } else if (curScreen === 'web') {
          this.autoScreenDoneForUrl = window.location.href;
        }
      }
    },

    // 自动选择当前账号可用的最高画质
    applyAutoBestQuality() {
      const settings = Store.getSettings();
      if (!settings.autoBestQuality) return;
      if (this.autoQualityDoneForUrl === window.location.href) return;

      const items = document.querySelectorAll('.bpx-player-ctrl-quality-menu .bpx-player-ctrl-quality-menu-item');
      if (!items.length) return;

      const isLogin = Boolean(AccountManager.currentNav?.isLogin);
      const isVip = Number(AccountManager.currentNav?.vipStatus || 0) === 1;
      let best = null;
      let bestVal = -1;

      items.forEach((li) => {
        const val = Number(li.getAttribute('data-value'));
        if (!Number.isFinite(val)) return;
        const needVip = Boolean(li.querySelector('.bpx-player-ctrl-quality-badge-bigvip'));
        if (needVip && !isVip) return;
        if (val >= 80 && !isLogin) return;
        if (val > bestVal) {
          bestVal = val;
          best = li;
        }
      });

      this.autoQualityDoneForUrl = window.location.href;
      if (best && !best.classList.contains('bpx-state-active')) {
        best.click();
        const label = (best.textContent || '').replace(/\s+/g, ' ').trim();
        if (label) this.showOsd(`📺 已切至 ${label}`);
      }
    },

    isFullscreenMode(target = null) {
      if (document.fullscreenElement || document.webkitFullscreenElement) return true;
      const container =
        (typeof target?.closest === 'function' && target.closest('.bpx-player-container')) ||
        this.getPlayerContainer();
      const screen = container?.getAttribute?.('data-screen') || '';
      return screen === 'full' || screen === 'web';
    },

    // 鼠标悬停播放器画面滚轮直接调音量（默认仅在全屏/网页全屏下生效，普通/宽屏正常下滑看评论区）
    installWheelVolume() {
      document.addEventListener(
        'wheel',
        (e) => {
          const s = Store.getSettings();
          if (!s.wheelVolume) return;
          if (e.ctrlKey || e.metaKey || e.altKey || Math.abs(e.deltaY) < 4) return;
          const target = e.target;
          if (!target || typeof target.closest !== 'function') return;
          if (!target.closest('.bpx-player-video-area')) return;
          if (target.closest('.bpx-player-ctrl-playbackrate-menu, .bpx-player-ctrl-quality-menu, .bpx-player-ctrl-setting-box, .bpx-player-dm-setting-box, .bp-listen-panel')) {
            return;
          }
          if (s.wheelVolumeFullOnly !== false && !this.isFullscreenMode(target)) return;
          const media = this.getMediaElement();
          if (!media || typeof media.volume !== 'number') return;
          e.preventDefault();
          e.stopPropagation();
          const step = e.deltaY < 0 ? 0.05 : -0.05;
          const nextVol = Math.round(Math.max(0, Math.min(1, media.volume + step)) * 100) / 100;
          if (nextVol > 0 && media.muted) media.muted = false;
          media.volume = nextVol;
          this.showOsd(`🔊 音量 ${Math.round(nextVol * 100)}%`);
        },
        { passive: false, capture: true }
      );
    },

    // 切换账号重载时保存与恢复播放状态
    saveResumeState() {
      const media = this.getMediaElement();
      if (!media) return;
      const container = this.getPlayerContainer();
      const state = {
        path: window.location.pathname + window.location.search,
        time: Number(media.currentTime || 0),
        paused: Boolean(media.paused),
        rate: this.activeSpeed,
        screen: container?.getAttribute('data-screen') || 'normal',
        ts: Date.now(),
      };
      try {
        sessionStorage.setItem(RESUME_SESSION_KEY, JSON.stringify(state));
      } catch {
        // ignore
      }
    },

    tryRestoreResumeState() {
      let raw = '';
      try {
        raw = sessionStorage.getItem(RESUME_SESSION_KEY) || '';
        sessionStorage.removeItem(RESUME_SESSION_KEY);
      } catch {
        return;
      }
      if (!raw) return;

      let state = null;
      try {
        state = JSON.parse(raw);
      } catch {
        return;
      }
      if (!state || Date.now() - state.ts > 35000) return;
      if (state.path !== window.location.pathname + window.location.search) return;

      let attempts = 0;
      const restore = () => {
        attempts++;
        const media = this.getMediaElement();
        if (media && (media.readyState >= 1 || media.duration > 0)) {
          if (state.time > 1) {
            media.currentTime = state.time;
          }
          if (state.rate) {
            this.setSpeed(state.rate, { showOsd: false, persist: false });
          }
          if (state.screen === 'wide') {
            document.querySelector('.bpx-player-ctrl-wide')?.click();
          } else if (state.screen === 'web') {
            document.querySelector('.bpx-player-ctrl-web')?.click();
          }
          if (!state.paused) {
            media.play?.().catch(() => {});
          }
          this.showOsd(`🔄 已无缝续播 ${formatTime(state.time)} · ${SpeedUtils.format(state.rate || 1)}`);
          return;
        }
        if (attempts < 40) {
          setTimeout(restore, 250);
        }
      };
      setTimeout(restore, 350);
    },

    // 播放器居中毛玻璃 OSD 提示
    showOsd(text) {
      UIManager.showPlayerOsd(text);
    },

    hookHistoryNavigation() {
      const wrap = (orig) =>
        function (...args) {
          const ret = orig.apply(this, args);
          PlayerEngine.schedulePlayerRefresh();
          return ret;
        };
      try {
        history.pushState = wrap(history.pushState);
        history.replaceState = wrap(history.replaceState);
        window.addEventListener('popstate', () => this.schedulePlayerRefresh());
      } catch {
        // ignore
      }
    },

    startObserver() {
      const root = document.body || document.documentElement;
      const playerSelector = '.bpx-player-container, #bilibili-player';
      const controls = 'video, bwp-video, .bpx-player-ctrl-playbackrate, .bpx-player-ctrl-volume, .bpx-player-ctrl-playbackrate-menu';
      const contains = (node, selector) => node.nodeType === 1 &&
        (node.matches(selector) || (node.childElementCount && node.querySelector(selector)));
      let player, timer, frame;
      const refresh = () => {
        frame = 0;
        clearTimeout(timer);
        const next = this.getPlayerContainer();
        if (next !== player) {
          local.disconnect();
          player = next;
          screenObserver.disconnect();
          if (player) {
            local.observe(player, { childList: true, subtree: true });
            screenObserver.observe(player, { attributes: true, attributeFilter: ['data-screen'] });
          }
          UIManager.syncPillVisibility();
        }
        if (player || this.listenLayout || this.nativeMenuBinding || location.href !== this.lastUrl) {
          this.tickAttach();
        }
        if (player) timer = setTimeout(refresh, document.hidden ? 30000 : 5000);
      };
      const schedule = () => {
        if (!frame) frame = requestAnimationFrame(refresh);
      };
      this.schedulePlayerRefresh = schedule;
      const screenObserver = new MutationObserver(() => UIManager.syncPillVisibility());
      const local = new MutationObserver(records => {
        if (frame || document.hidden) return;
        for (const record of records) {
          if ((player.id === 'bilibili-player' && [...record.addedNodes].some(node => contains(node, '.bpx-player-container'))) ||
              record.target.matches('.bpx-player-ctrl-playbackrate-menu') ||
              [...record.addedNodes, ...record.removedNodes].some(node => contains(node, controls))) {
            schedule();
            break;
          }
        }
      });
      document.addEventListener('visibilitychange', () => {
        cancelAnimationFrame(frame);
        refresh();
      });
      refresh();

      // 全站只筛选播放器挂载、登录弹窗、顶部提示与增量新增的视频卡片，不读取无关子树文本。
      const login = '.bili-mini-close-icon, .login-tip .close-btn, .unlogin-popover .close';
      let pending = false;
      const notices = new Set([root]);
      const filterRoots = new Set();
      const flush = () => {
        pending = false;
        for (const node of notices) {
          if (node.isConnected) PageEnhancer.dismissPluginNotice(node);
        }
        notices.clear();
        if (PageEnhancer.autoCloseLoginModal) {
          PageEnhancer.dismissLoginModal();
        }
        if (filterRoots.size > 0 && PageEnhancer.hasActiveKeywords && PageEnhancer.isFilterablePage()) {
          for (const node of filterRoots) {
            if (node.isConnected) PageEnhancer.applyKeywordFilter(node);
          }
        }
        filterRoots.clear();
      };
      const queue = () => {
        if (!pending) {
          pending = true;
          requestAnimationFrame(flush);
        }
      };
      queue();
      new MutationObserver(records => {
        if (player && !player.isConnected) schedule();
        const shouldFilter = PageEnhancer.hasActiveKeywords && PageEnhancer.isFilterablePage();
        for (const { target, addedNodes, removedNodes } of records) {
          if (!addedNodes.length && !removedNodes.length) continue;
          const inside = player?.contains(target);
          if (inside && !PageEnhancer.autoCloseLoginModal) continue;
          if (!inside && shouldFilter && removedNodes.length) {
            const cardHit = PageEnhancer.getOutermostCard(target);
            if (cardHit) {
              if (filterRoots.size < 64) filterRoots.add(cardHit);
              else { filterRoots.clear(); filterRoots.add(root); }
              queue();
            }
          }
          for (const node of addedNodes) {
            if ((!player || (!inside && player.id === 'bilibili-player')) && contains(node, playerSelector)) schedule();
            if (PageEnhancer.autoCloseLoginModal && contains(node, login)) queue();
            if (inside) continue;
            if (shouldFilter) {
              const cardHit = PageEnhancer.getOutermostCard(target) ||
                (node.nodeType === 1 && contains(node, PageEnhancer.CARD_SELECTOR) ? node : null);
              if (cardHit) {
                if (filterRoots.size < 64) filterRoots.add(cardHit);
                else { filterRoots.clear(); filterRoots.add(root); }
                queue();
              }
            }
            if (node.nodeType === 3 ? node.data.includes('浏览器插件影响') :
                node.nodeType === 1 && (target === root || target.closest('header, .bili-header') ||
                  node.matches('[class*="notice" i], [class*="warning" i], [class*="tip" i]') ||
                  node.firstElementChild?.firstChild?.nodeValue?.includes('浏览器插件影响') ||
                  node.firstChild?.nodeValue?.includes('浏览器插件影响'))) {
              if (notices.size < 32) notices.add(node);
              else { notices.clear(); notices.add(root); }
              queue();
            }
          }
        }
      }).observe(root, { childList: true, subtree: true });
    },

    stopSprint() {
      this.sprintKeyDown = '';
      clearTimeout(this.sprintTimer);
      this.sprintTimer = null;
      if (!this.isSprinting) return;
      this.isSprinting = false;
      this.applyRateToMedia(this.boundMedia || this.getMediaElement(), this.activeSpeed);
      this.syncNativeRateDisplay(this.activeSpeed);
      this.showOsd(`⚡ 恢复 ${SpeedUtils.format(this.activeSpeed)}`);
    },

    // 画中画 (PiP) 增强切换
    async togglePictureInPicture() {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
          this.showOsd('🖼️ 已退出画中画');
          return { active: false };
        }
        const media = this.getMediaElement();
        if (!media) {
          UIManager.toast('当前页面未检测到视频', 'warn');
          return { active: false, reason: 'no_media' };
        }
        if (typeof HTMLVideoElement !== 'undefined' && !(media instanceof HTMLVideoElement)) {
          UIManager.toast('当前播放器为 WASM 模式 (bwp-video)，请在播放设置中切换 AVC/HEVC 编码以开启画中画', 'warn');
          return { active: false, reason: 'wasm' };
        }
        if (document.pictureInPictureEnabled === false || typeof media.requestPictureInPicture !== 'function') {
          UIManager.toast('当前浏览器不支持画中画模式', 'warn');
          return { active: false, reason: 'unsupported' };
        }
        media.disablePictureInPicture = false;
        await media.requestPictureInPicture();
        this.applyRateToMedia(media, this.activeSpeed);
        this.showOsd('🖼️ 已进入画中画');
        return { active: true };
      } catch (err) {
        UIManager.toast(`画中画切换失败：${err?.message || err}`, 'warn');
        return { active: false, reason: 'error' };
      }
    },

    installHotkeys() {
      document.addEventListener(
        'keydown',
        (e) => {
          if (isEditableTarget(e.target)) return;
          const settings = Store.getSettings();
          const hk = settings.hotkeys || DEFAULT_HOTKEYS;

          // 全局快捷键（支持自定义）
          if (HotkeyUtils.matches(e, hk.toggleDrawer)) {
            e.preventDefault();
            UIManager.toggleDrawer();
            return;
          }
          if (HotkeyUtils.matches(e, hk.openAccounts)) {
            e.preventDefault();
            UIManager.openDrawerTab('accounts');
            return;
          }
          if (HotkeyUtils.matches(e, hk.openDownload)) {
            e.preventDefault();
            UIManager.openDrawerTab('download');
            return;
          }
          if (HotkeyUtils.matches(e, hk.togglePip)) {
            e.preventDefault();
            this.togglePictureInPicture();
            return;
          }

          // 保留 Alt + 1~9 快速秒切账号
          if (e.altKey && !e.ctrlKey && !e.metaKey) {
            const digitMatch = e.code?.match(/^Digit([1-9])$/);
            if (digitMatch) {
              const idx = Number(digitMatch[1]) - 1;
              const accounts = Store.getAccounts();
              if (accounts[idx]) {
                e.preventDefault();
                AccountManager.switchTo(accounts[idx].uid);
              }
              return;
            }
          }

          if (!settings.enableSpeedHotkeys) return;

          const media = this.getMediaElement();
          if (!media) return;

          // 长按冲刺倍速（默认 Backquote ` 键，或可选 ArrowRight）
          if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === settings.sprintKey) {
            if (e.repeat) {
              if (this.isSprinting) {
                e.preventDefault();
                e.stopImmediatePropagation();
              }
              return;
            }
            if (!this.sprintKeyDown) {
              this.sprintKeyDown = e.code;
              const delay = settings.sprintKey === 'ArrowRight' ? 280 : 120;
              this.sprintTimer = setTimeout(() => {
                if (!this.sprintKeyDown) return;
                this.isSprinting = true;
                const sprintRate = SpeedUtils.clamp(settings.sprintSpeed || 3.5);
                this.sprintRate = sprintRate;
                this.applyRateToMedia(media, sprintRate);
                this.syncNativeRateDisplay(sprintRate);
                this.showOsd(`🚀 冲刺中 ${SpeedUtils.format(sprintRate)}`);
              }, delay);
            }
            if (settings.sprintKey === 'Backquote') {
              e.preventDefault();
            }
            return;
          }

          const isPlain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
          // 加速 / 减速 / 1.0x 切换 / 截图（兼容自定义 + 默认 [ / ] 副键）
          if (HotkeyUtils.matches(e, hk.speedUp) || (isPlain && e.code === 'BracketRight' && hk.speedUp === 'KeyC')) {
            e.preventDefault();
            this.stepSpeed(Number(settings.speedStep) || 0.25);
          } else if (HotkeyUtils.matches(e, hk.speedDown) || (isPlain && e.code === 'BracketLeft' && hk.speedDown === 'KeyX')) {
            e.preventDefault();
            this.stepSpeed(-(Number(settings.speedStep) || 0.25));
          } else if (HotkeyUtils.matches(e, hk.speedToggle)) {
            e.preventDefault();
            this.toggleNormalAndCustomSpeed();
          } else if (HotkeyUtils.matches(e, hk.screenshot)) {
            e.preventDefault();
            this.takeScreenshot({ copyToClipboard: false });
          }
        },
        true
      );

      document.addEventListener('keyup', (e) => {
        if (e.code === this.sprintKeyDown) this.stopSprint();
      }, true);
      window.addEventListener('blur', () => this.stopSprint());
      window.addEventListener('pagehide', () => this.stopSprint());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.stopSprint();
      });
    },
  };

  // ============================================================================
  // 7.5 B 站音视频解析与下载引擎 (支持 WBI 签名、DASH 音画本地合并、纯音频 M4A/FLAC、直连 MP4)
  // ============================================================================
  const MediaDownloader = {
    QN_LABELS: {
      127: '8K 超高清',
      126: '杜比视界',
      125: 'HDR 真彩',
      120: '4K 超清',
      116: '1080P 60帧',
      112: '1080P+ 高码率',
      80: '1080P 高清',
      74: '720P 60帧',
      64: '720P 高清',
      32: '480P 清晰',
      16: '360P 流畅',
    },

    AUDIO_LABELS: {
      30251: { label: 'Hi-Res 无损', ext: 'flac' },
      30250: { label: '杜比全景声', ext: 'm4a' },
      30280: { label: '192K 高品质', ext: 'm4a' },
      30232: { label: '132K 标准', ext: 'm4a' },
      30216: { label: '64K 流畅', ext: 'm4a' },
    },

    CODEC_LABELS: {
      7: 'AVC/H.264',
      12: 'HEVC/H.265',
      13: 'AV1',
    },

    wbiCache: { imgKey: '', subKey: '', ts: 0 },
    resolvedKey: '',
    resolvedData: null,
    resolving: false,
    resolveError: '',
    pendingResolve: null,

    resetResolution() {
      this.pendingResolve = null;
      this.resolving = false;
      this.resolvedKey = '';
      this.resolvedData = null;
      this.resolveError = '';
    },

    get currentData() {
      return this.resolvedKey === UrlCleaner.getVideoKey() ? this.resolvedData : null;
    },
    selectedVideoIdx: 0,
    selectedAudioIdx: 0,

    LARGE_FILE_WARN_BYTES: 300 * 1024 * 1024,
    CHUNK_THRESHOLD_BYTES: 24 * 1024 * 1024,
    CHUNK_SIZE_BYTES: 8 * 1024 * 1024,
    MAX_CHUNK_RETRIES: 3,
    BATCH_COOLDOWN_MS: 900,
    pendingBatchResolve: null,

    // 多 P / 合集 / 番剧 / 播单批量下载队列状态
    batch: {
      catalogRootKey: '',
      loading: false,
      loadError: '',
      groups: [],
      activeGroupKey: '',
      selectedIds: new Set(),
      mode: 'merged', // 'merged' | 'audio' | 'video'
      targetQn: 'best', // 'best' | '120' | '116' | '112' | '80' | '64' | '32'
      audioPref: '192k', // '192k' | 'best' | '132k'
      running: false,
      doneCount: 0,
      failCount: 0,
      totalCount: 0,
      currentItemId: '',
      itemStates: {},
    },

    // 下载任务进度状态
    task: {
      active: false,
      stage: '',
      percent: 0,
      detail: '',
      controller: null,
      abortFn: null,
    },

    getEstimatedMergedBytes(data = this.currentData) {
      if (!data) return 0;
      const v = data.videos?.[this.selectedVideoIdx];
      const a = data.audios?.[this.selectedAudioIdx];
      return (v?.estimatedBytes || 0) + (a?.estimatedBytes || 0);
    },

    onStateChange: null,

    emitChange() {
      if (typeof this.onStateChange === 'function') {
        this.onStateChange();
      }
    },

    formatBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
      const units = ['B', 'KB', 'MB', 'GB'];
      let idx = 0;
      let val = bytes;
      while (val >= 1024 && idx < units.length - 1) {
        val /= 1024;
        idx++;
      }
      return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
    },

    async getWbiKeys() {
      if (this.wbiCache.imgKey && Date.now() - this.wbiCache.ts < 30 * 60 * 1000) {
        return this.wbiCache;
      }
      const resp = await fetch('https://api.bilibili.com/x/web-interface/nav', {
        credentials: 'include',
        cache: 'no-store',
      });
      const json = await resp.json();
      const imgUrl = json?.data?.wbi_img?.img_url || '';
      const subUrl = json?.data?.wbi_img?.sub_url || '';
      const imgKey = imgUrl.slice(imgUrl.lastIndexOf('/') + 1, imgUrl.lastIndexOf('.'));
      const subKey = subUrl.slice(subUrl.lastIndexOf('/') + 1, subUrl.lastIndexOf('.'));
      if (!imgKey || !subKey) {
        throw new Error('未能获取 B 站 WBI 签名密钥');
      }
      this.wbiCache = { imgKey, subKey, ts: Date.now() };
      return this.wbiCache;
    },

    parsePlayStreams(meta, { dash, directMp4 }) {
      // 整理视频流（按清晰度降序，同清晰度优先 AVC/H.264 便于全平台兼容）
      const durationSec = Number(dash?.duration || meta?.duration || 0);
      const rawVideos = Array.isArray(dash?.video) ? dash.video : [];
      const videos = rawVideos
        .map((v) => {
          const codec = this.CODEC_LABELS[v.codecid] || (v.codecs || '').split('.')[0] || 'Video';
          const qnName = this.QN_LABELS[v.id] || `${v.height || ''}P`;
          const mbps = v.bandwidth ? `${(v.bandwidth / 1000000).toFixed(1)}M` : '';
          const estimatedBytes = v.bandwidth && durationSec > 0 ? Math.round((v.bandwidth * durationSec) / 8) : 0;
          const sizeTag = estimatedBytes > 0 ? ` ~${this.formatBytes(estimatedBytes)}` : '';
          const urls = [v.baseUrl || v.base_url, ...(v.backupUrl || v.backup_url || [])].filter(Boolean);
          return {
            id: v.id,
            codecid: v.codecid,
            width: v.width || 0,
            height: v.height || 0,
            fps: v.frameRate || v.frame_rate || '',
            bandwidth: v.bandwidth || 0,
            estimatedBytes,
            codec,
            qnName,
            label: `${qnName} · ${codec}${mbps ? ` (${mbps})` : ''}${sizeTag}`,
            urls,
          };
        })
        .filter((v) => v.urls.length > 0)
        .sort((a, b) => {
          if (b.id !== a.id) return b.id - a.id;
          // 同画质优先 AVC (7) -> HEVC (12) -> AV1 (13)
          const order = { 7: 0, 12: 1, 13: 2 };
          return (order[a.codecid] ?? 9) - (order[b.codecid] ?? 9);
        });

      // 整理音频流（合并常规 audio、flac、dolby）
      const rawAudios = [];
      if (dash?.flac?.audio) rawAudios.push(dash.flac.audio);
      if (Array.isArray(dash?.dolby?.audio)) rawAudios.push(...dash.dolby.audio);
      if (Array.isArray(dash?.audio)) rawAudios.push(...dash.audio);

      const audioSeen = new Set();
      const audios = rawAudios
        .filter((a) => a && (a.baseUrl || a.base_url))
        .map((a) => {
          const info = this.AUDIO_LABELS[a.id] || {
            label: a.bandwidth ? `${Math.round(a.bandwidth / 1000)}K 音频` : '标准音频',
            ext: 'm4a',
          };
          const estimatedBytes = a.bandwidth && durationSec > 0 ? Math.round((a.bandwidth * durationSec) / 8) : 0;
          const sizeTag = estimatedBytes > 0 ? ` ~${this.formatBytes(estimatedBytes)}` : '';
          const urls = [a.baseUrl || a.base_url, ...(a.backupUrl || a.backup_url || [])].filter(Boolean);
          return {
            id: a.id,
            bandwidth: a.bandwidth || 0,
            estimatedBytes,
            ext: info.ext,
            label: `${info.label} (.${info.ext.toUpperCase()})${sizeTag}`,
            urls,
          };
        })
        .filter((a) => {
          const k = `${a.id}_${a.bandwidth}`;
          if (audioSeen.has(k)) return false;
          audioSeen.add(k);
          return true;
        })
        .sort((a, b) => b.bandwidth - a.bandwidth);

      if (!videos.length && !audios.length && !directMp4) {
        throw new Error('当前分集没有可用的音视频流，请检查登录状态或重试');
      }

      return {
        meta,
        videos,
        audios,
        directMp4,
        duration: dash?.duration || meta?.duration || 0,
      };
    },

    async resolveCurrentVideo({ force = false } = {}) {
      const key = UrlCleaner.getVideoKey();
      if (!force && this.resolvedKey === key && this.resolvedData) {
        return this.resolvedData;
      }
      // 切 P 或连续点重新解析时，仅允许最后一次请求更新面板。
      const request = {};
      this.pendingResolve = request;
      const isCurrent = () => this.pendingResolve === request && UrlCleaner.getVideoKey() === key;
      this.resolving = true;
      this.resolvedKey = key;
      this.resolvedData = null;
      this.resolveError = '';
      this.emitChange();

      try {
        const meta = await this.extractVideoMeta();
        if (!isCurrent()) return null;
        if (!meta) {
          throw new Error('当前页面不是可解析的视频或番剧播放页');
        }

        const streams = await this.fetchPlayStreams(meta);
        if (!isCurrent()) return null;

        const parsed = this.parsePlayStreams(meta, streams);
        // 默认选中兼容度最高的 192K/132K AAC M4A（便于合并 MP4 时所有播放器兼容）
        const preferredAudioIdx = parsed.audios.findIndex((a) => a.ext === 'm4a' && a.id !== 30250);
        this.selectedVideoIdx = 0;
        this.selectedAudioIdx = preferredAudioIdx >= 0 ? preferredAudioIdx : 0;

        this.resolvedData = parsed;
        return this.resolvedData;
      } catch (err) {
        if (isCurrent()) this.resolveError = err.message || '解析视频流失败';
        return null;
      } finally {
        if (this.pendingResolve === request) {
          this.pendingResolve = null;
          this.resolving = false;
          if (UrlCleaner.getVideoKey() !== key) this.resetResolution();
          this.emitChange();
        }
      }
    },

    async extractVideoMeta() {
      const path = window.location.pathname;
      const search = new URLSearchParams(window.location.search);

      // 1) 普通投稿视频 /video/BV... 或 /video/av...
      const bvMatch = path.match(/\/video\/(BV[0-9A-Za-z]+)/i);
      const avMatch = path.match(/\/video\/av(\d+)/i);
      if (bvMatch || avMatch) {
        const bvid = bvMatch ? bvMatch[1] : '';
        const aid = avMatch ? avMatch[1] : '';
        const p = Math.max(1, parseInt(search.get('p') || '1', 10) || 1);

        const getPart = (video) => {
          const page = video.pages?.[p - 1];
          const cid = page?.cid || (p === 1 && !video.pages?.length ? video.cid : null);
          if (!cid) return null;
          return {
            kind: 'video',
            bvid: video.bvid || bvid,
            aid: video.aid || aid,
            cid,
            p,
            title: video.title || document.title,
            partTitle: video.pages?.length > 1 ? page.part || `P${p}` : '',
            duration: page?.duration || video.duration || 0,
          };
        };

        const st = window.__INITIAL_STATE__?.videoData;
        if (st && ((bvid && st.bvid === bvid) || (aid && String(st.aid) === aid))) {
          const part = getPart(st);
          if (part) return part;
        }
        // 内嵌数据缺失或已过期时重新查询。找不到指定分 P 时不回退到第一集。
        const q = bvid ? `bvid=${encodeURIComponent(bvid)}` : `aid=${encodeURIComponent(aid)}`;
        const resp = await fetch(`https://api.bilibili.com/x/web-interface/view?${q}`, {
          credentials: 'include',
        });
        const json = await resp.json();
        if (json?.code !== 0 || !json.data) {
          throw new Error(json?.message || '获取视频信息失败');
        }
        const part = getPart(json.data);
        if (!part) throw new Error(`未能定位当前视频的 P${p}，请检查分集`);
        return part;
      }

      // 2) 番剧 / 影视 /bangumi/play/ep... 或 ss...
      const epMatch = path.match(/\/bangumi\/play\/ep(\d+)/i);
      const ssMatch = path.match(/\/bangumi\/play\/ss(\d+)/i);
      if (epMatch || ssMatch) {
        const epId = epMatch ? epMatch[1] : '';
        const ssId = ssMatch ? ssMatch[1] : '';
        const q = epId ? `ep_id=${epId}` : `season_id=${ssId}`;
        const resp = await fetch(`https://api.bilibili.com/pgc/view/web/season?${q}`, {
          credentials: 'include',
        });
        const json = await resp.json();
        const result = json?.result;
        if (!result) throw new Error(json?.message || '获取番剧信息失败');
        const eps = result.episodes || [];
        const targetEp = epId ? eps.find((e) => String(e.id) === epId) : eps[0];
        if (!targetEp?.cid) throw new Error('未能定位当前番剧分集');
        return {
          kind: 'bangumi',
          epId: targetEp.id,
          bvid: targetEp.bvid,
          aid: targetEp.aid,
          cid: targetEp.cid,
          title: result.season_title || result.title || document.title,
          partTitle: targetEp.long_title || targetEp.title || '',
          duration: Math.round((targetEp.duration || 0) / 1000),
        };
      }

      return null;
    },

    // durl 数组可能包含连续的多个片段，不能把第一段当作完整文件。
    singleMp4(data) {
      if (data?.durl?.length !== 1 || !data.durl[0]?.url) return null;
      const [file] = data.durl;
      return {
        qn: data.quality || 80,
        label: `${this.QN_LABELS[data.quality] || '高清'} 官方直连 MP4`,
        size: file.size || 0,
        urls: [file.url, ...(file.backup_url || [])].filter(Boolean),
      };
    },

    async fetchPlayStreams(meta) {
      let dash = null;
      let directMp4 = null;

      if (meta.kind === 'bangumi') {
        const dashResp = await fetch(
          `https://api.bilibili.com/pgc/player/web/playurl?ep_id=${meta.epId}&cid=${meta.cid}&qn=127&fnval=4048&fnver=0&fourk=1`,
          { credentials: 'include' }
        );
        const dashJson = await dashResp.json();
        dash = dashJson?.result?.dash || null;

        try {
          const mp4Resp = await fetch(
            `https://api.bilibili.com/pgc/player/web/playurl?ep_id=${meta.epId}&cid=${meta.cid}&qn=80&fnval=1&fnver=0`,
            { credentials: 'include' }
          );
          const mp4Json = await mp4Resp.json();
          directMp4 = this.singleMp4(mp4Json?.result);
        } catch {
          // optional
        }
        return { dash, directMp4 };
      }

      // 普通视频：优先走 WBI 签名请求完整 DASH 流 (4K/1080P60/Hi-Res/AV1/HEVC/AVC)
      const idParam = meta.bvid ? { bvid: meta.bvid } : { avid: meta.aid };
      const idQuery = meta.bvid ? `bvid=${encodeURIComponent(meta.bvid)}` : `aid=${encodeURIComponent(meta.aid)}`;
      try {
        const { imgKey, subKey } = await this.getWbiKeys();
        const dashQuery = WbiSigner.signParams(
          {
            ...idParam,
            cid: meta.cid,
            qn: 127,
            fnval: 4048,
            fnver: 0,
            fourk: 1,
          },
          imgKey,
          subKey
        );
        const dashResp = await fetch(`https://api.bilibili.com/x/player/wbi/playurl?${dashQuery}`, {
          credentials: 'include',
        });
        const dashJson = await dashResp.json();
        if (dashJson?.code === 0 && dashJson.data?.dash) {
          dash = dashJson.data.dash;
        }
      } catch {
        // fallback below
      }

      // 若 WBI 失败，回退至页面内嵌 window.__playinfo__ 或旧接口
      if (!dash) {
        const pi = window.__playinfo__?.data;
        if (pi?.dash && pi.cid && String(pi.cid) === String(meta.cid)) {
          dash = pi.dash;
        } else {
          const fbResp = await fetch(
            `https://api.bilibili.com/x/player/playurl?${idQuery}&cid=${meta.cid}&qn=80&fnval=16&fourk=1`,
            { credentials: 'include' }
          );
          const fbJson = await fbResp.json();
          dash = fbJson?.data?.dash || null;
        }
      }

      // 顺带探测官方单文件 MP4 (fnval=1)，提供极速零合并选项
      try {
        const { imgKey, subKey } = await this.getWbiKeys();
        const mp4Query = WbiSigner.signParams(
          {
            ...idParam,
            cid: meta.cid,
            qn: 80,
            fnval: 1,
            fnver: 0,
            platform: 'html5',
            high_quality: 1,
          },
          imgKey,
          subKey
        );
        const mp4Resp = await fetch(`https://api.bilibili.com/x/player/wbi/playurl?${mp4Query}`, {
          credentials: 'include',
        });
        const mp4Json = await mp4Resp.json();
        directMp4 = this.singleMp4(mp4Json?.data);
      } catch {
        // optional
      }

      if (!dash && !directMp4) {
        throw new Error('未能获取到音视频流地址（可能需要登录大会员或版权受限）');
      }
      return { dash, directMp4 };
    },

    parseContentLength(headersStr) {
      if (!headersStr || typeof headersStr !== 'string') return 0;
      const m = headersStr.match(/content-length:\s*(\d+)/i);
      const val = m ? Number(m[1]) : 0;
      return Number.isFinite(val) && val > 0 ? val : 0;
    },

    downloadBinarySingle(url, onProgress, signal = null, { expectedBytes = 0 } = {}) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(new Error('__ABORTED__'));
        const startTs = Date.now();
        let reqHandle = null;
        let progressTotal = 0;
        const self = this;
        const onAbort = () => {
          try { reqHandle?.abort?.(); } catch {}
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        reqHandle = GM_xmlhttpRequest({
          method: 'GET',
          url,
          responseType: 'arraybuffer',
          headers: {
            Referer: window.location.href || 'https://www.bilibili.com/',
            Origin: 'https://www.bilibili.com',
          },
          onprogress(e) {
            if (e.lengthComputable && e.total > 0) progressTotal = e.total;
            const elapsed = Math.max(0.2, (Date.now() - startTs) / 1000);
            const speed = e.loaded / elapsed;
            onProgress?.(e.loaded, e.total || 0, speed);
          },
          onload(res) {
            signal?.removeEventListener('abort', onAbort);
            if (signal?.aborted) return reject(new Error('__ABORTED__'));
            const gotBytes = res.response?.byteLength || 0;
            if (gotBytes <= 0) {
              return reject(new Error(`CDN 返回空响应或状态 ${res.status}`));
            }
            // 仅接受完整的 200 响应，或明确覆盖 0..(total-1) 的完整 206 响应
            if (res.status === 206) {
              const r = self.parseContentRange(res.responseHeaders);
              if (!r || r.start !== 0 || r.total <= 0 || r.end !== r.total - 1 || gotBytes !== r.total) {
                return reject(new Error(`CDN 仅返回部分内容 (${r ? `${r.start}-${r.end}/${r.total}` : 'unknown'})`));
              }
            } else if (res.status !== 200) {
              return reject(new Error(`CDN 返回状态 ${res.status}`));
            }
            const cl = self.parseContentLength(res.responseHeaders);
            if (cl > 0 && gotBytes !== cl) {
              return reject(new Error(`下载不完整：收到 ${gotBytes} / 期望 ${cl} 字节`));
            }
            if (expectedBytes > 0 && gotBytes !== expectedBytes) {
              return reject(new Error(`下载体积不匹配：收到 ${gotBytes} / 期望 ${expectedBytes} 字节`));
            }
            if (cl === 0 && expectedBytes === 0 && progressTotal > 0 && gotBytes < progressTotal) {
              return reject(new Error(`下载不完整：收到 ${gotBytes} / 期望 ${progressTotal} 字节`));
            }
            resolve(res.response);
          },
          onerror() {
            signal?.removeEventListener('abort', onAbort);
            reject(new Error('CDN 下载连接失败'));
          },
          onabort() {
            signal?.removeEventListener('abort', onAbort);
            reject(new Error('__ABORTED__'));
          },
        });
        this.task.abortFn = onAbort;
      });
    },

    parseContentRange(headersStr) {
      if (!headersStr || typeof headersStr !== 'string') return null;
      const m = headersStr.match(/content-range:\s*bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
      if (!m) return null;
      const start = Number(m[1]);
      const end = Number(m[2]);
      const total = m[3] === '*' ? 0 : Number(m[3]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
      return { start, end, total: Number.isFinite(total) ? total : 0 };
    },

    parseContentRangeTotal(headersStr) {
      return this.parseContentRange(headersStr)?.total || 0;
    },

    requestRangeSlice(url, start, end, onProgress, signal = null) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(new Error('__ABORTED__'));
        let reqHandle = null;
        const onAbort = () => {
          try { reqHandle?.abort?.(); } catch {}
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        reqHandle = GM_xmlhttpRequest({
          method: 'GET',
          url,
          responseType: 'arraybuffer',
          headers: {
            Referer: window.location.href || 'https://www.bilibili.com/',
            Origin: 'https://www.bilibili.com',
            Range: `bytes=${start}-${end}`,
          },
          onprogress(e) {
            onProgress?.(e.loaded || 0);
          },
          onload(res) {
            signal?.removeEventListener('abort', onAbort);
            if (signal?.aborted) return reject(new Error('__ABORTED__'));
            resolve({
              status: res.status,
              response: res.response,
              responseHeaders: res.responseHeaders || '',
            });
          },
          onerror() {
            signal?.removeEventListener('abort', onAbort);
            reject(new Error('CDN 分块连接失败'));
          },
          onabort() {
            signal?.removeEventListener('abort', onAbort);
            reject(new Error('__ABORTED__'));
          },
        });
        this.task.abortFn = onAbort;
      });
    },

    async downloadChunkedSingle(url, onProgress, signal = null, { chunkSize = this.CHUNK_SIZE_BYTES, maxRetries = this.MAX_CHUNK_RETRIES } = {}) {
      if (signal?.aborted) throw new Error('__ABORTED__');
      const startTs = Date.now();
      const probe = await this.requestRangeSlice(url, 0, 0, null, signal);
      const probeRange = this.parseContentRange(probe.responseHeaders);
      const total = probeRange?.total || 0;

      // 服务器不支持 206 分块、返回范围异常或体积小于单块阈值时，无缝回退为整文件下载
      if (
        probe.status !== 206 ||
        !probeRange ||
        probeRange.start !== 0 ||
        probeRange.end !== 0 ||
        !probe.response ||
        probe.response.byteLength !== 1 ||
        total <= chunkSize
      ) {
        if (probe.status === 200 && probe.response && probe.response.byteLength > 0) {
          const cl = this.parseContentLength(probe.responseHeaders);
          const gotBytes = probe.response.byteLength;
          if ((total === 0 || gotBytes === total) && (cl === 0 || gotBytes === cl)) {
            return probe.response;
          }
        }
        return this.downloadBinarySingle(url, onProgress, signal, { expectedBytes: total });
      }

      const out = new Uint8Array(total);
      out[0] = new Uint8Array(probe.response)[0];
      let offset = 1;

      while (offset < total) {
        if (signal?.aborted) throw new Error('__ABORTED__');
        const end = Math.min(total - 1, offset + chunkSize - 1);
        const expectedLen = end - offset + 1;
        let fetched = null;
        let lastErr = new Error('分块下载失败');

        for (let attempt = 0; attempt < maxRetries; attempt++) {
          if (signal?.aborted) throw new Error('__ABORTED__');
          try {
            const res = await this.requestRangeSlice(
              url,
              offset,
              end,
              (loaded) => {
                const elapsed = Math.max(0.2, (Date.now() - startTs) / 1000);
                const curLoaded = Math.min(total, offset + loaded);
                onProgress?.(curLoaded, total, curLoaded / elapsed);
              },
              signal
            );
            if (res.status === 200 && res.response && res.response.byteLength === total && new Uint8Array(res.response)[0] === out[0]) {
              const cl = this.parseContentLength(res.responseHeaders);
              if (cl === 0 || res.response.byteLength === cl) {
                return res.response;
              }
            }
            const chunkRange = this.parseContentRange(res.responseHeaders);
            if (
              res.status !== 206 ||
              !res.response ||
              res.response.byteLength !== expectedLen ||
              !chunkRange ||
              chunkRange.start !== offset ||
              chunkRange.end !== end ||
              (chunkRange.total !== 0 && chunkRange.total !== total)
            ) {
              throw new Error(`分块范围校验失败 (${offset}-${end}/${total}，实际状态 ${res.status})`);
            }
            fetched = res.response;
            break;
          } catch (err) {
            if (err.message === '__ABORTED__' || signal?.aborted) throw new Error('__ABORTED__');
            lastErr = err;
            if (attempt < maxRetries - 1) {
              await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
            }
          }
        }

        if (!fetched) throw lastErr;
        out.set(new Uint8Array(fetched), offset);
        offset = end + 1;
        const elapsed = Math.max(0.2, (Date.now() - startTs) / 1000);
        onProgress?.(offset, total, offset / elapsed);
      }

      return out.buffer;
    },

    async downloadBinaryWithFallback(urls, onProgress, signal = null, { estimatedBytes = 0, forceChunked = false } = {}) {
      let lastErr = new Error('无可用下载地址');
      const useChunked = forceChunked || (Store.getSettings().chunkedDownload !== false && estimatedBytes >= this.CHUNK_THRESHOLD_BYTES);
      for (const u of urls) {
        if (useChunked) {
          if (signal?.aborted) throw new Error('__ABORTED__');
          try {
            return await this.downloadChunkedSingle(u, onProgress, signal);
          } catch (err) {
            if (err.message === '__ABORTED__' || signal?.aborted) throw new Error('__ABORTED__');
            lastErr = err;
            continue;
          }
        }
        // 每个 CDN 地址失败后自动重试 1 次（短暂退避），提升大文件稳定性
        for (let attempt = 0; attempt < 2; attempt++) {
          if (signal?.aborted) throw new Error('__ABORTED__');
          try {
            return await this.downloadBinarySingle(u, onProgress, signal);
          } catch (err) {
            if (err.message === '__ABORTED__' || signal?.aborted) throw new Error('__ABORTED__');
            lastErr = err;
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 600));
            }
          }
        }
      }
      throw lastErr;
    },

    async acquireSaveHandle(filename, mime) {
      if (!Store.getSettings().preferStreamSave) return null;
      const picker = (typeof window !== 'undefined' && window.showSaveFilePicker) || globalThis.showSaveFilePicker;
      if (typeof picker !== 'function') return null;
      const ext = filename.includes('.') ? filename.slice(filename.lastIndexOf('.')) : '.mp4';
      try {
        return await picker({
          suggestedName: filename,
          types: [{ description: 'Media File', accept: { [mime]: [ext] } }],
        });
      } catch (err) {
        if (err?.name === 'AbortError') throw new Error('__ABORTED__');
        return null;
      }
    },

    async saveChunksToDisk(chunks, filename, mime, fileHandle = null, signal = null) {
      if (signal?.aborted) throw new Error('__ABORTED__');
      if (fileHandle && typeof fileHandle.createWritable === 'function') {
        const writable = await fileHandle.createWritable();
        const MAX_SLICE = 4 * 1024 * 1024;
        try {
          for (const chunk of chunks) {
            if (signal?.aborted) throw new Error('__ABORTED__');
            const view = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
            if (view.byteLength <= MAX_SLICE) {
              await writable.write(view);
              if (signal?.aborted) throw new Error('__ABORTED__');
            } else {
              for (let pos = 0; pos < view.byteLength; pos += MAX_SLICE) {
                if (signal?.aborted) throw new Error('__ABORTED__');
                await writable.write(view.subarray(pos, Math.min(view.byteLength, pos + MAX_SLICE)));
                if (signal?.aborted) throw new Error('__ABORTED__');
              }
            }
          }
          if (signal?.aborted) throw new Error('__ABORTED__');
          await writable.close();
        } catch (err) {
          try { await writable.abort?.(); } catch {}
          throw err;
        }
        return 'stream';
      }
      if (signal?.aborted) throw new Error('__ABORTED__');
      this.saveBlob(new Blob(chunks, { type: mime }), filename);
      return 'blob';
    },

    saveBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    },

    abortCurrent() {
      if (!this.task.active) return;
      try { this.task.controller?.abort(); } catch {}
      if (typeof this.task.abortFn === 'function') {
        try { this.task.abortFn(); } catch {}
      }
    },

    buildBaseFilename(meta, suffix = '') {
      const main = sanitizeFilename(meta.title || 'bilibili');
      const part = meta.partTitle ? `_${sanitizeFilename(meta.partTitle)}` : '';
      const tag = suffix ? `_[${sanitizeFilename(suffix)}]` : '';
      return `${main}${part}${tag}`;
    },

    async runTask(executor) {
      if (this.task.active) {
        UIManager.toast('已有下载任务正在进行中，请稍候或先取消', 'warn');
        return;
      }
      const controller = new AbortController();
      this.task = { active: true, stage: '准备下载...', percent: 0, detail: '', controller, abortFn: null };
      this.emitChange();
      try {
        await executor(controller.signal);
      } catch (err) {
        if (err.message === '__ABORTED__' || controller.signal.aborted) {
          UIManager.toast('已取消下载任务', 'info');
        } else {
          UIManager.toast(`下载失败：${err.message}`, 'error');
        }
      } finally {
        this.task = { active: false, stage: '', percent: 0, detail: '', controller: null, abortFn: null };
        this.emitChange();
      }
    },

    async downloadMergedMp4() {
      const data = this.currentData;
      if (!data) return;
      const video = data.videos[this.selectedVideoIdx];
      const audio = data.audios[this.selectedAudioIdx];
      if (!video || !audio) {
        return UIManager.toast('缺少视频轨或音频轨，无法合并', 'warn');
      }

      const filename = `${this.buildBaseFilename(data.meta, video.qnName)}.mp4`;
      let fileHandle = null;
      try {
        fileHandle = await this.acquireSaveHandle(filename, 'video/mp4');
      } catch (err) {
        if (err.message === '__ABORTED__') return UIManager.toast('已取消保存', 'info');
      }

      await this.runTask(async (signal) => {
        this.task.stage = `1/3 下载视频轨 (${video.qnName})...`;
        this.emitChange();
        let videoBuf = await this.downloadBinaryWithFallback(video.urls, (loaded, total, speed) => {
          const pct = total > 0 ? Math.min(70, Math.round((loaded / total) * 70)) : 20;
          this.task.percent = pct;
          this.task.detail = `${this.formatBytes(loaded)}${total ? ` / ${this.formatBytes(total)}` : ''} · ${this.formatBytes(speed)}/s`;
          this.emitChange();
        }, signal, { estimatedBytes: video.estimatedBytes || 0 });

        this.task.stage = `2/3 下载音频轨 (${audio.label})...`;
        this.task.percent = 72;
        this.emitChange();
        let audioBuf = await this.downloadBinaryWithFallback(audio.urls, (loaded, total, speed) => {
          const pct = total > 0 ? 72 + Math.min(18, Math.round((loaded / total) * 18)) : 82;
          this.task.percent = pct;
          this.task.detail = `${this.formatBytes(loaded)}${total ? ` / ${this.formatBytes(total)}` : ''} · ${this.formatBytes(speed)}/s`;
          this.emitChange();
        }, signal, { estimatedBytes: audio.estimatedBytes || 0 });

        const useWorker = Store.getSettings().useWorkerMux !== false;
        this.task.stage = useWorker ? '3/3 后台线程无损合并 MP4 中...' : '3/3 本地零拷贝无损合并 MP4 中...';
        this.task.percent = 91;
        this.task.detail = '可随时点击取消 · 零上传零重编码';
        this.emitChange();

        const muxFn = useWorker && typeof Fmp4Muxer.muxInWorker === 'function'
          ? Fmp4Muxer.muxInWorker
          : Fmp4Muxer.muxAsync;
        const { chunks, totalBytes, usedWorker } = await muxFn(videoBuf, audioBuf, {
          signal,
          onProgress: (p) => {
            this.task.percent = 91 + Math.round((p / 100) * 8);
            this.emitChange();
          },
        });
        if (signal.aborted) throw new Error('__ABORTED__');

        // 优先流式直写磁盘；否则用分片视图数组构造 Blob 避免二次拷贝
        if (fileHandle) {
          this.task.stage = '正在写入磁盘...';
          this.emitChange();
        }
        const saveMode = await this.saveChunksToDisk(chunks, filename, 'video/mp4', fileHandle, signal);
        videoBuf = null;
        audioBuf = null;

        this.task.percent = 100;
        this.emitChange();
        const tag = `${usedWorker ? 'Worker' : '本地'}${saveMode === 'stream' ? '+直写磁盘' : ''}`;
        UIManager.toast(`✅ 完整视频已保存 (${tag})：${filename} (${this.formatBytes(totalBytes)})`, 'success');
      });
    },

    async downloadAudioOnly() {
      const data = this.currentData;
      const audio = data?.audios?.[this.selectedAudioIdx];
      if (!audio) return UIManager.toast('未找到音频轨', 'warn');

      const ext = audio.ext || 'm4a';
      const mime = ext === 'flac' ? 'audio/flac' : 'audio/mp4';
      const filename = `${this.buildBaseFilename(data.meta, '音频')}.${ext}`;
      let fileHandle = null;
      try {
        fileHandle = await this.acquireSaveHandle(filename, mime);
      } catch (err) {
        if (err.message === '__ABORTED__') return UIManager.toast('已取消保存', 'info');
      }

      await this.runTask(async (signal) => {
        this.task.stage = `正在下载纯音频 (${audio.label})...`;
        this.emitChange();
        const buf = await this.downloadBinaryWithFallback(audio.urls, (loaded, total, speed) => {
          this.task.percent = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
          this.task.detail = `${this.formatBytes(loaded)}${total ? ` / ${this.formatBytes(total)}` : ''} · ${this.formatBytes(speed)}/s`;
          this.emitChange();
        }, signal, { estimatedBytes: audio.estimatedBytes || 0 });
        if (fileHandle) {
          this.task.stage = '正在写入磁盘...';
          this.emitChange();
        }
        await this.saveChunksToDisk([new Uint8Array(buf)], filename, mime, fileHandle, signal);
        UIManager.toast(`🎵 纯音频已保存：${filename} (${this.formatBytes(buf.byteLength)})`, 'success');
      });
    },

    async downloadVideoOnly() {
      const data = this.currentData;
      const video = data?.videos?.[this.selectedVideoIdx];
      if (!video) return UIManager.toast('未找到视频轨', 'warn');

      const filename = `${this.buildBaseFilename(data.meta, `${video.qnName}_无声`)}.mp4`;
      let fileHandle = null;
      try {
        fileHandle = await this.acquireSaveHandle(filename, 'video/mp4');
      } catch (err) {
        if (err.message === '__ABORTED__') return UIManager.toast('已取消保存', 'info');
      }

      await this.runTask(async (signal) => {
        this.task.stage = `正在下载纯视频轨 (${video.qnName})...`;
        this.emitChange();
        const buf = await this.downloadBinaryWithFallback(video.urls, (loaded, total, speed) => {
          this.task.percent = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
          this.task.detail = `${this.formatBytes(loaded)}${total ? ` / ${this.formatBytes(total)}` : ''} · ${this.formatBytes(speed)}/s`;
          this.emitChange();
        }, signal, { estimatedBytes: video.estimatedBytes || 0 });
        if (fileHandle) {
          this.task.stage = '正在写入磁盘...';
          this.emitChange();
        }
        await this.saveChunksToDisk([new Uint8Array(buf)], filename, 'video/mp4', fileHandle, signal);
        UIManager.toast(`🎞️ 纯视频轨已保存：${filename} (${this.formatBytes(buf.byteLength)})`, 'success');
      });
    },

    async downloadDirectMp4() {
      const data = this.currentData;
      const mp4 = data?.directMp4;
      if (!mp4) return UIManager.toast('当前视频无直连 MP4 流，请使用上方「合并完整视频」', 'warn');

      const filename = `${this.buildBaseFilename(data.meta, '直连MP4')}.mp4`;
      let fileHandle = null;
      try {
        fileHandle = await this.acquireSaveHandle(filename, 'video/mp4');
      } catch (err) {
        if (err.message === '__ABORTED__') return UIManager.toast('已取消保存', 'info');
      }

      await this.runTask(async (signal) => {
        this.task.stage = `正在极速下载官方直连 MP4...`;
        this.emitChange();
        const buf = await this.downloadBinaryWithFallback(mp4.urls, (loaded, total, speed) => {
          this.task.percent = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
          this.task.detail = `${this.formatBytes(loaded)}${total ? ` / ${this.formatBytes(total)}` : ''} · ${this.formatBytes(speed)}/s`;
          this.emitChange();
        }, signal, { estimatedBytes: mp4.size || 0 });
        if (fileHandle) {
          this.task.stage = '正在写入磁盘...';
          this.emitChange();
        }
        await this.saveChunksToDisk([new Uint8Array(buf)], filename, 'video/mp4', fileHandle, signal);
        UIManager.toast(`⚡ 官方 MP4 已保存：${filename} (${this.formatBytes(buf.byteLength)})`, 'success');
      });
    },

    copyFfmpegCommand() {
      const data = this.currentData;
      const video = data?.videos?.[this.selectedVideoIdx];
      const audio = data?.audios?.[this.selectedAudioIdx];
      if (!video || !audio) return UIManager.toast('请先解析音视频流', 'warn');
      const outName = `${this.buildBaseFilename(data.meta, video.qnName)}.mp4`;
      const ref = window.location.href || 'https://www.bilibili.com/';
      const cmd = `ffmpeg -headers "Referer: ${ref}\\r\\n" -i "${video.urls[0]}" -headers "Referer: ${ref}\\r\\n" -i "${audio.urls[0]}" -c copy "${outName}"`;
      if (typeof GM_setClipboard === 'function') GM_setClipboard(cmd);
      else navigator.clipboard?.writeText(cmd);
      UIManager.toast('已复制 FFmpeg 合并命令到剪贴板（超大 4K/8K 推荐）', 'success');
    },

    // ========================================================================
    // 多 P / 合集 / 番剧 / 播单批量下载队列
    // ========================================================================
    getBatchRootKey(loc = window.location) {
      const path = loc?.pathname || '';
      const bvMatch = path.match(/\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
      if (bvMatch) return `video:${bvMatch[1]}`;
      const epMatch = path.match(/\/bangumi\/play\/((?:ep|ss)\d+)/i);
      if (epMatch) return `bangumi:${epMatch[1]}`;
      if (path.startsWith('/list/') || path.startsWith('/medialist/play/')) {
        return `list:${path}`;
      }
      return '';
    },

    getActiveBatchGroup() {
      return this.batch.groups.find((g) => g.key === this.batch.activeGroupKey) || this.batch.groups[0] || null;
    },

    resetBatchCatalog() {
      if (this.batch.running) return;
      this.pendingBatchResolve = null;
      this.batch.catalogRootKey = '';
      this.batch.loading = false;
      this.batch.loadError = '';
      this.batch.groups = [];
      this.batch.activeGroupKey = '';
      this.batch.selectedIds = new Set();
      this.batch.doneCount = 0;
      this.batch.failCount = 0;
      this.batch.totalCount = 0;
      this.batch.currentItemId = '';
      this.batch.itemStates = {};
    },

    async ensureMetaCid(meta) {
      if (meta?.cid) return meta;
      if (!meta?.bvid && !meta?.aid) {
        throw new Error('缺少视频标识 (bvid/aid)，无法获取分集 cid');
      }
      const q = meta.bvid ? `bvid=${encodeURIComponent(meta.bvid)}` : `aid=${encodeURIComponent(meta.aid)}`;
      const resp = await fetch(`https://api.bilibili.com/x/web-interface/view?${q}`, { credentials: 'include' });
      const json = await resp.json();
      if (json?.code !== 0 || !json.data) {
        throw new Error(json?.message || '获取分集信息失败');
      }
      const d = json.data;
      const pIdx = Math.max(1, Number(meta.p) || 1) - 1;
      const page = d.pages?.[pIdx] || d.pages?.[0];
      const cid = page?.cid || d.cid;
      if (!cid) throw new Error('未能定位该分集的 cid');
      return {
        ...meta,
        bvid: d.bvid || meta.bvid,
        aid: d.aid || meta.aid,
        cid,
        duration: meta.duration || page?.duration || d.duration || 0,
      };
    },

    async extractBatchGroups() {
      const path = window.location.pathname || '';
      const search = new URLSearchParams(window.location.search || '');

      // 1) 普通视频：同时提取「分 P 列表」与「UGC 合集」
      const bvMatch = path.match(/\/video\/(BV[0-9A-Za-z]+)/i);
      const avMatch = path.match(/\/video\/av(\d+)/i);
      if (bvMatch || avMatch) {
        const bvid = bvMatch ? bvMatch[1] : '';
        const aid = avMatch ? avMatch[1] : '';
        const p = Math.max(1, parseInt(search.get('p') || '1', 10) || 1);

        let videoData = window.__INITIAL_STATE__?.videoData;
        if (!videoData || !((bvid && videoData.bvid === bvid) || (aid && String(videoData.aid) === aid))) {
          const q = bvid ? `bvid=${encodeURIComponent(bvid)}` : `aid=${encodeURIComponent(aid)}`;
          const resp = await fetch(`https://api.bilibili.com/x/web-interface/view?${q}`, { credentials: 'include' });
          const json = await resp.json();
          if (json?.code !== 0 || !json.data) {
            throw new Error(json?.message || '获取视频分集信息失败');
          }
          videoData = json.data;
        }

        const groups = [];
        if (Array.isArray(videoData.pages) && videoData.pages.length > 1) {
          const items = videoData.pages
            .filter((pg) => pg && pg.cid)
            .map((pg, idx) => {
              const pageNo = pg.page || idx + 1;
              const pad = String(pageNo).padStart(2, '0');
              const rawPart = String(pg.part || '').trim();
              const partLabel = rawPart && rawPart !== `P${pageNo}` ? `P${pad}_${rawPart}` : `P${pad}`;
              return {
                id: `p_${videoData.bvid || videoData.aid}_${pg.cid}`,
                order: pageNo,
                badge: `P${pageNo}`,
                title: rawPart || `第 ${pageNo} P`,
                duration: pg.duration || 0,
                vipBadge: '',
                isCurrent: pageNo === p,
                meta: {
                  kind: 'video',
                  bvid: videoData.bvid || bvid,
                  aid: videoData.aid || aid,
                  cid: pg.cid,
                  p: pageNo,
                  title: videoData.title || document.title || 'bilibili',
                  partTitle: partLabel,
                  duration: pg.duration || 0,
                },
              };
            });
          if (items.length > 1) {
            groups.push({
              key: 'pages',
              label: `分P列表 (${items.length})`,
              title: videoData.title || document.title || '分P列表',
              items,
            });
          }
        }

        const season = videoData.ugc_season;
        if (season && Array.isArray(season.sections)) {
          const multiSec = season.sections.length > 1;
          const seasonItems = [];
          let order = 0;
          for (const sec of season.sections) {
            const secPrefix = multiSec && sec?.title && sec.title !== '正片' ? `${sec.title}_` : '';
            const eps = Array.isArray(sec?.episodes) ? sec.episodes : [];
            for (const ep of eps) {
              if (!ep) continue;
              const epTitle = String(ep.title || ep.arc?.title || '').trim() || `第${order + 1}集`;
              const displayBase = `${secPrefix}${epTitle}`;
              if (Array.isArray(ep.pages) && ep.pages.length > 1) {
                for (let pi = 0; pi < ep.pages.length; pi++) {
                  const pg = ep.pages[pi];
                  if (!pg?.cid) continue;
                  order++;
                  const pad = String(order).padStart(2, '0');
                  const pgTitle = String(pg.part || `P${pi + 1}`).trim();
                  const fullTitle = `${displayBase} - ${pgTitle}`;
                  seasonItems.push({
                    id: `s_${ep.bvid || ep.aid}_${pg.cid}`,
                    order,
                    badge: `#${pad}`,
                    title: fullTitle,
                    duration: pg.duration || 0,
                    vipBadge: '',
                    isCurrent: Boolean(
                      ((ep.bvid && ep.bvid === videoData.bvid) || (ep.aid && String(ep.aid) === String(videoData.aid))) &&
                      (pg.page || pi + 1) === p
                    ),
                    meta: {
                      kind: 'video',
                      bvid: ep.bvid || '',
                      aid: ep.aid || '',
                      cid: pg.cid,
                      p: pg.page || pi + 1,
                      title: season.title || videoData.title || 'collection',
                      partTitle: `${pad}_${fullTitle}`,
                      duration: pg.duration || 0,
                    },
                  });
                }
              } else {
                const cid = ep.cid || ep.page?.cid || ep.pages?.[0]?.cid || null;
                if (!cid && !ep.bvid && !ep.aid) continue;
                order++;
                const pad = String(order).padStart(2, '0');
                const dur = ep.arc?.duration || ep.page?.duration || 0;
                seasonItems.push({
                  id: `s_${ep.bvid || ep.aid}_${cid || order}`,
                  order,
                  badge: `#${pad}`,
                  title: displayBase,
                  duration: dur,
                  vipBadge: '',
                  isCurrent: Boolean(
                    (ep.bvid && ep.bvid === videoData.bvid) ||
                    (cid && videoData.cid && String(cid) === String(videoData.cid))
                  ),
                  meta: {
                    kind: 'video',
                    bvid: ep.bvid || '',
                    aid: ep.aid || '',
                    cid,
                    p: 1,
                    title: season.title || videoData.title || 'collection',
                    partTitle: `${pad}_${displayBase}`,
                    duration: dur,
                  },
                });
              }
            }
          }
          if (seasonItems.length > 1) {
            groups.push({
              key: 'season',
              label: `合集 (${seasonItems.length})`,
              title: season.title || videoData.title || '视频合集',
              items: seasonItems,
            });
          }
        }
        return groups;
      }

      // 2) 番剧 / 影视选集
      const epMatch = path.match(/\/bangumi\/play\/ep(\d+)/i);
      const ssMatch = path.match(/\/bangumi\/play\/ss(\d+)/i);
      if (epMatch || ssMatch) {
        const epId = epMatch ? epMatch[1] : '';
        const ssId = ssMatch ? ssMatch[1] : '';
        const q = epId ? `ep_id=${epId}` : `season_id=${ssId}`;
        const resp = await fetch(`https://api.bilibili.com/pgc/view/web/season?${q}`, { credentials: 'include' });
        const json = await resp.json();
        const result = json?.result;
        if (!result || !Array.isArray(result.episodes)) return [];
        const items = result.episodes
          .filter((ep) => ep && ep.cid)
          .map((ep, idx) => {
            const order = idx + 1;
            const pad = String(order).padStart(2, '0');
            const badge = ep.title
              ? (/^\d+$/.test(String(ep.title)) ? `第${ep.title}话` : String(ep.title))
              : `#${pad}`;
            const dur = Math.round((ep.duration || 0) / 1000);
            const title = ep.long_title || ep.title || `第${order}集`;
            return {
              id: `ep_${ep.id}_${ep.cid}`,
              order,
              badge,
              title,
              duration: dur,
              vipBadge: ep.badge || '',
              isCurrent: epId ? String(ep.id) === String(epId) : idx === 0,
              meta: {
                kind: 'bangumi',
                epId: ep.id,
                bvid: ep.bvid,
                aid: ep.aid,
                cid: ep.cid,
                title: result.season_title || result.title || 'bangumi',
                partTitle: [ep.title, ep.long_title].filter(Boolean).join('_') || `EP${pad}`,
                duration: dur,
              },
            };
          });
        return items.length > 1
          ? [{ key: 'bangumi', label: `正片选集 (${items.length})`, title: result.season_title || result.title || '番剧', items }]
          : [];
      }

      // 3) 播单 / 稍后再看 / 收藏夹播放列表
      if (path.startsWith('/list/') || path.startsWith('/medialist/play/')) {
        const list = window.__INITIAL_STATE__?.resourceList;
        if (!Array.isArray(list) || list.length <= 1) return [];
        const listTitle = window.__INITIAL_STATE__?.mediaListInfo?.title || '播单合集';
        const curBvid = search.get('bvid') || '';
        const items = list
          .filter((r) => r && (r.bv_id || r.bvid || r.id))
          .map((r, idx) => {
            const order = idx + 1;
            const pad = String(order).padStart(2, '0');
            const bvid = r.bv_id || r.bvid || '';
            const cid = r.pages?.[0]?.cid || r.cid || null;
            const title = r.title || `第${order}项`;
            return {
              id: `list_${bvid || r.id}_${cid || order}`,
              order,
              badge: `#${pad}`,
              title,
              duration: r.duration || 0,
              vipBadge: '',
              isCurrent: Boolean(curBvid && bvid === curBvid),
              meta: {
                kind: 'video',
                bvid,
                aid: r.id || r.aid || '',
                cid,
                p: 1,
                title: listTitle,
                partTitle: `${pad}_${title}`,
                duration: r.duration || 0,
              },
            };
          });
        return items.length > 1
          ? [{ key: 'playlist', label: `播单列表 (${items.length})`, title: listTitle, items }]
          : [];
      }

      return [];
    },

    async resolveBatchCatalog({ force = false } = {}) {
      if (this.batch.running) return this.batch.groups;
      const rootKey = this.getBatchRootKey();
      if (!rootKey) {
        this.resetBatchCatalog();
        return [];
      }
      if (!force && this.batch.catalogRootKey === rootKey && !this.batch.loading && !this.batch.loadError) {
        return this.batch.groups;
      }

      const request = {};
      this.pendingBatchResolve = request;
      this.batch.loading = true;
      this.batch.loadError = '';
      this.batch.catalogRootKey = rootKey;
      this.emitChange();

      try {
        const groups = await this.extractBatchGroups();
        if (this.pendingBatchResolve !== request || this.getBatchRootKey() !== rootKey) {
          return [];
        }
        this.batch.groups = groups;
        const keepKey = groups.some((g) => g.key === this.batch.activeGroupKey);
        if (!keepKey) {
          this.batch.activeGroupKey = groups.find((g) => g.key === 'pages')?.key || groups[0]?.key || '';
        }
        const activeGroup = this.getActiveBatchGroup();
        if (activeGroup && this.batch.selectedIds.size === 0) {
          const curItem = activeGroup.items.find((it) => it.isCurrent) || activeGroup.items[0];
          if (curItem) this.batch.selectedIds.add(curItem.id);
        }
        return groups;
      } catch (err) {
        if (this.pendingBatchResolve === request) {
          this.batch.loadError = err?.message || '获取合集/分P列表失败';
        }
        return [];
      } finally {
        if (this.pendingBatchResolve === request) {
          this.pendingBatchResolve = null;
          this.batch.loading = false;
          this.emitChange();
        }
      }
    },

    pickBatchStreams(parsed, { mode = 'merged', targetQn = 'best', audioPref = '192k' } = {}) {
      const pickVideo = (videos) => {
        if (!targetQn || targetQn === 'best') return videos[0];
        const maxQn = Number(targetQn);
        return videos.find((v) => v.id <= maxQn) || videos[videos.length - 1];
      };
      const pickM4a = (audios) =>
        audios.find((a) => a.ext === 'm4a' && a.id !== 30250) ||
        audios.find((a) => a.ext === 'm4a') ||
        null;

      if (mode === 'audio') {
        if (!parsed.audios.length) throw new Error('该分集无可用音轨');
        if (audioPref === 'best') return { kind: 'audio_only', audio: parsed.audios[0] };
        if (audioPref === '132k') {
          return {
            kind: 'audio_only',
            audio: parsed.audios.find((a) => a.id === 30232) || pickM4a(parsed.audios) || parsed.audios[0],
          };
        }
        return { kind: 'audio_only', audio: pickM4a(parsed.audios) || parsed.audios[0] };
      }

      if (mode === 'video') {
        if (!parsed.videos.length) throw new Error('该分集无可用视频轨');
        return { kind: 'video_only', video: pickVideo(parsed.videos) };
      }

      // merged: 仅使用兼容 ISO-BMFF 的 M4A 音轨进行 fMP4 合并，避免将 FLAC 混入 MP4
      const m4a = pickM4a(parsed.audios);
      if (parsed.videos.length > 0 && m4a) {
        return { kind: 'dash_merge', video: pickVideo(parsed.videos), audio: m4a };
      }
      if (parsed.directMp4) {
        return { kind: 'direct_mp4', directMp4: parsed.directMp4 };
      }
      throw new Error('该分集无可用合并流（可能需要大会员或版权受限）');
    },

    dedupeFilename(filename, usedSet) {
      if (!(usedSet instanceof Set)) return filename;
      const lower = filename.toLowerCase();
      if (!usedSet.has(lower)) {
        usedSet.add(lower);
        return filename;
      }
      const dot = filename.lastIndexOf('.');
      const base = dot > 0 ? filename.slice(0, dot) : filename;
      const ext = dot > 0 ? filename.slice(dot) : '';
      let idx = 2;
      while (idx < 999) {
        const cand = `${base}_(${idx})${ext}`;
        if (!usedSet.has(cand.toLowerCase())) {
          usedSet.add(cand.toLowerCase());
          return cand;
        }
        idx++;
      }
      return filename;
    },

    async acquireBatchDirectoryHandle() {
      if (!Store.getSettings().preferStreamSave) return null;
      const picker = (typeof window !== 'undefined' && window.showDirectoryPicker) || globalThis.showDirectoryPicker;
      if (typeof picker !== 'function') return null;
      try {
        return await picker({ mode: 'readwrite' });
      } catch (err) {
        if (err?.name === 'AbortError') throw new Error('__ABORTED__');
        return null;
      }
    },

    async saveChunksToBatchTarget(chunks, filename, mime, dirHandle = null, signal = null) {
      if (signal?.aborted) throw new Error('__ABORTED__');
      if (dirHandle && typeof dirHandle.getFileHandle === 'function') {
        const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
        return this.saveChunksToDisk(chunks, filename, mime, fileHandle, signal);
      }
      return this.saveChunksToDisk(chunks, filename, mime, null, signal);
    },

    sleepWithAbort(ms, signal = null) {
      if (!ms || ms <= 0) return Promise.resolve();
      if (signal?.aborted) return Promise.reject(new Error('__ABORTED__'));
      return new Promise((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer);
          reject(new Error('__ABORTED__'));
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    },

    async executeBatchItem(item, { index, total, mode, targetQn, audioPref, dirHandle, usedFilenames, signal }) {
      const prefix = `[${index}/${total}] ${item.badge}`;
      const setItemState = (status, text, frac = 0) => {
        this.batch.itemStates[item.id] = { status, text };
        this.task.percent = Math.min(99, Math.round((((index - 1) + frac) / total) * 100));
        this.emitChange();
      };

      this.task.stage = `${prefix} 正在解析音视频流...`;
      this.task.detail = item.title;
      setItemState('running', '解析中', 0.04);

      const fullMeta = await this.ensureMetaCid(item.meta);
      if (signal?.aborted) throw new Error('__ABORTED__');
      const streams = await this.fetchPlayStreams(fullMeta);
      if (signal?.aborted) throw new Error('__ABORTED__');
      const parsed = this.parsePlayStreams(fullMeta, streams);
      const choice = this.pickBatchStreams(parsed, { mode, targetQn, audioPref });

      if (choice.kind === 'audio_only') {
        const audio = choice.audio;
        const ext = audio.ext || 'm4a';
        const mime = ext === 'flac' ? 'audio/flac' : 'audio/mp4';
        const filename = this.dedupeFilename(`${this.buildBaseFilename(fullMeta, '音频')}.${ext}`, usedFilenames);
        this.task.stage = `${prefix} 下载纯音频 (${audio.label})...`;
        setItemState('running', '下载中', 0.1);
        const buf = await this.downloadBinaryWithFallback(audio.urls, (loaded, tot, speed) => {
          const frac = tot > 0 ? 0.1 + Math.min(0.82, (loaded / tot) * 0.82) : 0.45;
          this.task.detail = `${this.formatBytes(loaded)}${tot ? ` / ${this.formatBytes(tot)}` : ''} · ${this.formatBytes(speed)}/s`;
          setItemState('running', tot > 0 ? `${Math.round((loaded / tot) * 100)}%` : '下载中', frac);
        }, signal, { estimatedBytes: audio.estimatedBytes || 0 });
        setItemState('running', '保存中', 0.94);
        await this.saveChunksToBatchTarget([new Uint8Array(buf)], filename, mime, dirHandle, signal);
        return { filename, bytes: buf.byteLength };
      }

      if (choice.kind === 'video_only') {
        const video = choice.video;
        const filename = this.dedupeFilename(`${this.buildBaseFilename(fullMeta, `${video.qnName}_无声`)}.mp4`, usedFilenames);
        this.task.stage = `${prefix} 下载纯视频 (${video.qnName})...`;
        setItemState('running', '下载中', 0.1);
        const buf = await this.downloadBinaryWithFallback(video.urls, (loaded, tot, speed) => {
          const frac = tot > 0 ? 0.1 + Math.min(0.82, (loaded / tot) * 0.82) : 0.45;
          this.task.detail = `${this.formatBytes(loaded)}${tot ? ` / ${this.formatBytes(tot)}` : ''} · ${this.formatBytes(speed)}/s`;
          setItemState('running', tot > 0 ? `${Math.round((loaded / tot) * 100)}%` : '下载中', frac);
        }, signal, { estimatedBytes: video.estimatedBytes || 0 });
        setItemState('running', '保存中', 0.94);
        await this.saveChunksToBatchTarget([new Uint8Array(buf)], filename, 'video/mp4', dirHandle, signal);
        return { filename, bytes: buf.byteLength };
      }

      if (choice.kind === 'direct_mp4') {
        const mp4 = choice.directMp4;
        const filename = this.dedupeFilename(`${this.buildBaseFilename(fullMeta, '直连MP4')}.mp4`, usedFilenames);
        this.task.stage = `${prefix} 下载官方直连 MP4...`;
        setItemState('running', '下载中', 0.1);
        const buf = await this.downloadBinaryWithFallback(mp4.urls, (loaded, tot, speed) => {
          const frac = tot > 0 ? 0.1 + Math.min(0.82, (loaded / tot) * 0.82) : 0.45;
          this.task.detail = `${this.formatBytes(loaded)}${tot ? ` / ${this.formatBytes(tot)}` : ''} · ${this.formatBytes(speed)}/s`;
          setItemState('running', tot > 0 ? `${Math.round((loaded / tot) * 100)}%` : '下载中', frac);
        }, signal, { estimatedBytes: mp4.size || 0 });
        setItemState('running', '保存中', 0.94);
        await this.saveChunksToBatchTarget([new Uint8Array(buf)], filename, 'video/mp4', dirHandle, signal);
        return { filename, bytes: buf.byteLength };
      }

      // dash_merge
      const { video, audio } = choice;
      const filename = this.dedupeFilename(`${this.buildBaseFilename(fullMeta, video.qnName)}.mp4`, usedFilenames);
      this.task.stage = `${prefix} 1/3 下载视频轨 (${video.qnName})...`;
      setItemState('running', '视频 0%', 0.08);
      let videoBuf = await this.downloadBinaryWithFallback(video.urls, (loaded, tot, speed) => {
        const pct = tot > 0 ? Math.round((loaded / tot) * 100) : 0;
        const frac = tot > 0 ? 0.08 + Math.min(0.58, (loaded / tot) * 0.58) : 0.35;
        this.task.detail = `${this.formatBytes(loaded)}${tot ? ` / ${this.formatBytes(tot)}` : ''} · ${this.formatBytes(speed)}/s`;
        setItemState('running', tot > 0 ? `视频 ${pct}%` : '视频下载', frac);
      }, signal, { estimatedBytes: video.estimatedBytes || 0 });

      this.task.stage = `${prefix} 2/3 下载音频轨 (${audio.label})...`;
      setItemState('running', '音频 0%', 0.68);
      let audioBuf = await this.downloadBinaryWithFallback(audio.urls, (loaded, tot, speed) => {
        const pct = tot > 0 ? Math.round((loaded / tot) * 100) : 0;
        const frac = tot > 0 ? 0.68 + Math.min(0.15, (loaded / tot) * 0.15) : 0.75;
        this.task.detail = `${this.formatBytes(loaded)}${tot ? ` / ${this.formatBytes(tot)}` : ''} · ${this.formatBytes(speed)}/s`;
        setItemState('running', tot > 0 ? `音频 ${pct}%` : '音频下载', frac);
      }, signal, { estimatedBytes: audio.estimatedBytes || 0 });

      const useWorker = Store.getSettings().useWorkerMux !== false;
      this.task.stage = `${prefix} 3/3 ${useWorker ? '后台合并' : '本地合并'} MP4...`;
      this.task.detail = '可随时点击取消';
      setItemState('running', '合并中', 0.85);
      const muxFn = useWorker && typeof Fmp4Muxer.muxInWorker === 'function'
        ? Fmp4Muxer.muxInWorker
        : Fmp4Muxer.muxAsync;
      const { chunks, totalBytes } = await muxFn(videoBuf, audioBuf, {
        signal,
        onProgress: (p) => {
          setItemState('running', `合并 ${p}%`, 0.85 + (p / 100) * 0.08);
        },
      });
      if (signal?.aborted) throw new Error('__ABORTED__');

      setItemState('running', '保存中', 0.95);
      await this.saveChunksToBatchTarget(chunks, filename, 'video/mp4', dirHandle, signal);
      videoBuf = null;
      audioBuf = null;
      return { filename, bytes: totalBytes };
    },

    async startBatchDownload({ retryFailedOnly = false } = {}) {
      if (this.task.active) {
        UIManager.toast('已有下载任务正在进行中，请稍候或先取消', 'warn');
        return;
      }
      const group = this.getActiveBatchGroup();
      if (!group) {
        UIManager.toast('未检测到可批量下载的分P或合集', 'warn');
        return;
      }
      const targets = retryFailedOnly
        ? group.items.filter((it) => {
            const st = this.batch.itemStates[it.id]?.status;
            return st === 'error' || st === 'cancelled';
          })
        : group.items.filter((it) => this.batch.selectedIds.has(it.id));

      if (!targets.length) {
        UIManager.toast(retryFailedOnly ? '当前没有失败或取消的分集' : '请先勾选至少 1 集', 'warn');
        return;
      }

      let dirHandle = null;
      try {
        dirHandle = await this.acquireBatchDirectoryHandle();
      } catch (err) {
        if (err.message === '__ABORTED__') return UIManager.toast('已取消选择保存目录', 'info');
      }

      const mode = this.batch.mode;
      const targetQn = this.batch.targetQn;
      const audioPref = this.batch.audioPref;
      const usedFilenames = new Set();

      this.batch.running = true;
      this.batch.doneCount = 0;
      this.batch.failCount = 0;
      this.batch.totalCount = targets.length;
      this.batch.currentItemId = '';
      if (!retryFailedOnly) {
        this.batch.itemStates = {};
      }
      for (const it of targets) {
        this.batch.itemStates[it.id] = { status: 'pending', text: '排队中' };
      }

      try {
        await this.runTask(async (signal) => {
          let cancelled = false;
          for (let i = 0; i < targets.length; i++) {
            const item = targets[i];
            if (signal.aborted) {
              cancelled = true;
              for (let j = i; j < targets.length; j++) {
                this.batch.itemStates[targets[j].id] = { status: 'cancelled', text: '已取消' };
              }
              break;
            }
            this.batch.currentItemId = item.id;
            try {
              await this.executeBatchItem(item, {
                index: i + 1,
                total: targets.length,
                mode,
                targetQn,
                audioPref,
                dirHandle,
                usedFilenames,
                signal,
              });
              this.batch.doneCount++;
              this.batch.itemStates[item.id] = { status: 'done', text: '✅ 完成' };
              this.emitChange();
            } catch (err) {
              if (err?.message === '__ABORTED__' || signal.aborted) {
                cancelled = true;
                for (let j = i; j < targets.length; j++) {
                  this.batch.itemStates[targets[j].id] = { status: 'cancelled', text: '已取消' };
                }
                break;
              }
              this.batch.failCount++;
              this.batch.itemStates[item.id] = {
                status: 'error',
                text: `❌ 失败`,
                error: err?.message || '未知错误',
              };
              this.emitChange();
            }

            if (i < targets.length - 1) {
              try {
                await this.sleepWithAbort(this.BATCH_COOLDOWN_MS, signal);
              } catch {
                cancelled = true;
                for (let j = i + 1; j < targets.length; j++) {
                  this.batch.itemStates[targets[j].id] = { status: 'cancelled', text: '已取消' };
                }
                break;
              }
            }
          }

          if (cancelled) {
            throw new Error('__ABORTED__');
          }
          this.task.percent = 100;
          this.emitChange();
          const summary = `批量队列完成：成功 ${this.batch.doneCount} / ${targets.length} 集${this.batch.failCount ? `，失败 ${this.batch.failCount} 集（可点重试）` : ''}`;
          UIManager.toast(summary, this.batch.failCount ? 'warn' : 'success');
        });
      } finally {
        this.batch.running = false;
        this.batch.currentItemId = '';
        this.emitChange();
      }
    },
  };

  // ============================================================================
  // 7.6 字幕文本搜索与空降引擎 (SubtitleEngine)
  // ============================================================================
  const SubtitleEngine = {
    key: '',
    tracks: [],
    activeIdx: 0,
    cues: [],
    loading: false,
    error: '',
    query: '',

    reset() {
      this.key = '';
      this.tracks = [];
      this.activeIdx = 0;
      this.cues = [];
      this.loading = false;
      this.error = '';
    },

    async fetchTrackCues(url) {
      const fullUrl = url.startsWith('//') ? `https:${url}` : url.replace(/^http:/, 'https:');
      let text = '';
      try {
        const res = await gmRequest({ url: fullUrl, anonymous: false });
        text = res.responseText || '';
      } catch {
        const resp = await fetch(fullUrl);
        text = await resp.text();
      }
      const json = JSON.parse(text);
      const body = Array.isArray(json?.body) ? json.body : [];
      return body
        .filter((item) => item && typeof item.content === 'string')
        .map((item) => ({
          from: Number(item.from) || 0,
          to: Number(item.to) || 0,
          content: item.content.trim(),
        }))
        .filter((item) => item.content);
    },

    async loadForCurrentVideo({ trackIdx = 0, force = false } = {}) {
      const curKey = UrlCleaner.getVideoKey();
      if (!force && this.key === curKey && this.tracks.length > 0 && trackIdx === this.activeIdx && this.cues.length > 0) {
        return this.cues;
      }
      this.loading = true;
      this.error = '';
      try {
        let tracks = this.key === curKey && !force ? this.tracks : [];
        if (tracks.length === 0) {
          const meta = await MediaDownloader.extractVideoMeta();
          if (!meta || !meta.cid) throw new Error('当前页面未检测到可读取字幕的视频');
          let json = null;
          try {
            const { imgKey, subKey } = await MediaDownloader.getWbiKeys();
            const q = WbiSigner.signParams(
              meta.bvid ? { bvid: meta.bvid, cid: meta.cid } : { aid: meta.aid, cid: meta.cid },
              imgKey,
              subKey
            );
            const r = await fetch(`https://api.bilibili.com/x/player/wbi/v2?${q}`, { credentials: 'include' });
            json = await r.json();
          } catch {
            // fallback below
          }
          if (!json || json.code !== 0) {
            const q = meta.bvid ? `bvid=${encodeURIComponent(meta.bvid)}&cid=${meta.cid}` : `aid=${meta.aid}&cid=${meta.cid}`;
            const r = await fetch(`https://api.bilibili.com/x/player/v2?${q}`, { credentials: 'include' });
            json = await r.json();
          }
          const raw = json?.data?.subtitle?.subtitles;
          tracks = Array.isArray(raw) ? raw.filter((t) => t && t.subtitle_url) : [];
        }
        this.key = curKey;
        this.tracks = tracks;
        if (tracks.length === 0) {
          this.cues = [];
          this.error = '该视频暂无外挂或 AI 字幕（或需登录后获取）';
          return [];
        }
        const safeIdx = Math.max(0, Math.min(tracks.length - 1, trackIdx));
        this.activeIdx = safeIdx;
        this.cues = await this.fetchTrackCues(tracks[safeIdx].subtitle_url);
        return this.cues;
      } catch (err) {
        this.error = err.message || '加载字幕失败';
        this.cues = [];
        return [];
      } finally {
        this.loading = false;
      }
    },

    search(keyword = this.query) {
      const q = String(keyword || '').trim().toLowerCase();
      if (!q) return this.cues.slice(0, 60);
      return this.cues.filter((c) => c.content.toLowerCase().includes(q)).slice(0, 60);
    },
  };

  // ============================================================================
  // 8. 页面净化与体验增强 (纯 CSS 开关，不破坏 B 站核心布局)
  // ============================================================================
  const PageEnhancer = {
    styleEl: null,
    CARD_SELECTOR: '.bili-video-card, .feed-card, .bili-feed-card, .video-list-item',
    hasActiveKeywords: false,
    textObserver: null,

    apply() {
      const s = Store.getSettings();
      this.autoCloseLoginModal = s.autoCloseLoginModal;
      this.hasActiveKeywords = this.normalizeKeywords(s.filterKeywords).length > 0;
      const rules = [`
        button.bp-listen {
          display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box;
          flex: none; align-self: center; margin: 0; padding: 0 6px; border: 0;
          cursor: pointer; color: white; background: transparent; font: inherit; line-height: 1;
          white-space: nowrap; text-shadow: 0 1px 3px #000;
        }
        .bp-listen:hover, .bp-listen[aria-pressed="true"] { color: #62dcff; }
        ${LISTEN_STYLES}
      `];
      if (s.injectNativeRateMenu) {
        rules.push('.bpx-player-ctrl-playbackrate-menu { max-height: 360px !important; overflow-y: auto !important; scrollbar-width: thin; }');
      }

      if (s.hideHomeCarousel) {
        // 首页轮播占两行两列，原站按卡片序号留白，并在窄屏隐藏末尾推荐。
        const grid = '.recommended-container_floor-aside > .container';
        const excludeAds = s.hideHomeAds
          ? ':not(.ad-report,.video-card-ad-small,.vcd):not(:has(.bili-video-card__info--ad,.video-card-ad-small,.ad-report,.vcd))'
          : '';
        rules.push(`
          ${grid} > .recommended-swipe {
            display: none !important;
          }
          ${grid} > :is(.feed-card,.bili-video-card,.floor-single-card) {
            margin-top: 0 !important;
          }
          ${grid} > .feed-card${excludeAds}:not([data-bp-kw-hidden="1"]):not(:has([data-bp-kw-hidden="1"])) {
            display: block !important;
          }
        `);
      }

      if (s.hideHomeAds) {
        rules.push(`
          .palette-button-wrap .fixed-card:has(.btn-ad, .pop-ad),
          .feed-card:has(.bili-video-card__info--ad),
          .bili-video-card:has(.bili-video-card__info--ad),
          .bili-feed-card:has(.bili-video-card__info--ad),
          .ad-report,
          .video-card-ad-small,
          .vcd,
          .floor-single-card:has([class*="ad"]) {
            display: none !important;
          }
        `);
      }

      if (s.hideRightPromo) {
        rules.push(`
          #slide_ad,
          .ad-floor-exp,
          .pop-live-small-mode,
          .activity-m-v1,
          .video-page-special-card-small,
          .right-bottom-banner {
            display: none !important;
          }
        `);
      }

      if (s.hideDownloadTip) {
        rules.push(`
          .download-entry,
          .desktop-download-tip,
          .bili-header .download-client-trigger,
          .vip-login-tip {
            display: none !important;
          }
        `);
      }

      if (s.hideEndOverlay) {
        rules.push(`
          .bpx-player-ending-wrap {
            display: none !important;
          }
        `);
      }

      rules.push(`
        [data-bp-kw-hidden="1"],
        .recommended-container_floor-aside > .container > .feed-card[data-bp-kw-hidden="1"],
        .recommended-container_floor-aside > .container > .feed-card:has([data-bp-kw-hidden="1"]) {
          display: none !important;
        }
      `);

      if (!this.styleEl) {
        this.styleEl = document.createElement('style');
        this.styleEl.id = 'bilipulse-enhance-style';
        (document.head || document.documentElement).appendChild(this.styleEl);
      }
      this.styleEl.textContent = rules.join('\n');
      if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        this.applyKeywordFilter(document);
      }
      this.syncKeywordObserver();
    },

    getOutermostCard(node) {
      let cur = node?.nodeType === 1 ? node : node?.parentElement;
      if (!cur || typeof cur.closest !== 'function') return null;
      let outermost = null;
      while (cur) {
        const hit = cur.closest(this.CARD_SELECTOR);
        if (!hit) break;
        outermost = hit;
        cur = hit.parentElement;
      }
      return outermost;
    },

    syncKeywordObserver() {
      const shouldObserve =
        this.hasActiveKeywords &&
        this.isFilterablePage() &&
        typeof MutationObserver === 'function' &&
        typeof document !== 'undefined' &&
        Boolean(document.body);
      if (!shouldObserve) {
        if (this.textObserver) {
          this.textObserver.disconnect();
          this.textObserver = null;
        }
        return;
      }
      if (this.textObserver) return;
      const dirty = new Set();
      let pending = false;
      const flush = () => {
        pending = false;
        if (!this.hasActiveKeywords || !this.isFilterablePage()) {
          dirty.clear();
          return;
        }
        for (const card of dirty) {
          if (card.isConnected) this.applyKeywordFilter(card);
        }
        dirty.clear();
      };
      this.textObserver = new MutationObserver((records) => {
        for (const record of records) {
          const card = this.getOutermostCard(record.target);
          if (!card) continue;
          if (dirty.size < 64) dirty.add(card);
          else { dirty.clear(); dirty.add(document.body); }
          if (!pending) {
            pending = true;
            const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
            raf(flush);
          }
        }
      });
      this.textObserver.observe(document.body, { characterData: true, subtree: true });
    },

    normalizeKeywords(list) {
      if (!Array.isArray(list)) return [];
      const seen = new Set();
      const out = [];
      for (const raw of list) {
        const kw = String(raw || '').trim().slice(0, 120);
        if (!kw) continue;
        const key = kw.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(kw);
      }
      return out;
    },

    matchFilterKeyword(text, keywords, author = '') {
      const list = this.normalizeKeywords(keywords);
      if (!list.length) return null;
      const fullText = String(text || '');
      const fullLower = fullText.toLowerCase();
      const authorLower = String(author || '').toLowerCase();

      for (const rule of list) {
        // 支持 up:作者名 语法精确屏蔽 UP 主
        if (/^up[:：]/i.test(rule)) {
          const target = rule.slice(3).trim().toLowerCase();
          if (!target) continue;
          if (authorLower ? authorLower.includes(target) : fullLower.includes(target)) {
            return rule;
          }
          continue;
        }
        // 支持 /正则/flags 语法，异常正则自动回退到普通文本匹配
        const rxMatch = rule.match(/^\/(.+)\/([a-z]*)$/i);
        if (rxMatch) {
          const flags = rxMatch[2].replace(/g/gi, '') || 'i';
          try {
            const rx = new RegExp(rxMatch[1], flags);
            if (rx.test(fullText)) return rule;
          } catch {
            if (fullLower.includes(rule.toLowerCase())) return rule;
          }
          continue;
        }
        if (fullLower.includes(rule.toLowerCase())) return rule;
      }
      return null;
    },

    isFilterablePage() {
      try {
        const host = location.hostname || '';
        const path = location.pathname || '/';
        if (host === 'search.bilibili.com') return true;
        if (host === 'www.bilibili.com' || host === 'bilibili.com') {
          return path === '/' || path === '/index.html' || path.startsWith('/v/popular') || path.startsWith('/v/');
        }
        return false;
      } catch {
        return false;
      }
    },

    applyKeywordFilter(root = document, { force = false } = {}) {
      if (!root || typeof root.querySelectorAll !== 'function') return { hidden: 0 };
      const s = Store.getSettings();
      const keywords = this.normalizeKeywords(s.filterKeywords);
      this.hasActiveKeywords = keywords.length > 0;
      const cardSelector = this.CARD_SELECTOR;

      if (keywords.length === 0 || (!force && !this.isFilterablePage())) {
        if (typeof root.getAttribute === 'function' && root.getAttribute('data-bp-kw-hidden') === '1') {
          root.removeAttribute('data-bp-kw-hidden');
        }
        root.querySelectorAll('[data-bp-kw-hidden="1"]').forEach((el) => {
          el.removeAttribute('data-bp-kw-hidden');
        });
        this.syncKeywordObserver();
        return { hidden: 0 };
      }

      const outerRoot = this.getOutermostCard(root);
      const scanRoot = outerRoot || root;
      const cardSet = new Set(Array.from(scanRoot.querySelectorAll(cardSelector)));
      if (typeof scanRoot.matches === 'function' && scanRoot.matches(cardSelector)) {
        cardSet.add(scanRoot);
      }
      let hidden = 0;
      for (const card of cardSet) {
        const authorEl = card.querySelector?.('.bili-video-card__info--author, .up-name, .author');
        const author = authorEl?.textContent || '';
        const hit = this.matchFilterKeyword(card.textContent || '', keywords, author);
        if (hit) {
          card.setAttribute('data-bp-kw-hidden', '1');
          hidden++;
        } else if (card.getAttribute('data-bp-kw-hidden') === '1') {
          card.removeAttribute('data-bp-kw-hidden');
        }
      }
      this.syncKeywordObserver();
      return { hidden };
    },

    dismissPluginNotice(node) {
      if (!node || (node.nodeType !== 1 && node.nodeType !== 3)) return;
      const hint = '浏览器插件影响';
      if (!node.textContent?.includes(hint)) return;
      const root = node.nodeType === 3 ? node.parentElement : node;
      if (!root || root.closest('script, style, textarea, [contenteditable="true"]')) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.data.includes(hint)) continue;
        let bar = walker.currentNode.parentElement;
        if (bar.closest('script, style, textarea, [contenteditable="true"]')) continue;
        for (let depth = 0; depth < 5 && bar && bar !== document.body; depth++, bar = bar.parentElement) {
          const text = bar.textContent.replace(/\s/g, '');
          if (text.length > 120) break;
          if (!text.includes('检测到您的页面展示可能受到浏览器插件影响') || !text.includes('插件白名单')) continue;
          const rect = bar.getBoundingClientRect();
          if (rect.top < -10 || rect.top > 100 || rect.height > 80 || rect.height === 0) continue;
          const close = bar.querySelector('[class*="close" i], [aria-label="关闭"], [title="关闭"]');
          if (close && !close.closest('a[href]')) {
            close.click();
            return;
          }
          // 无可辨识关闭按钮时，仅隐藏横跨页顶的提示条，避免误点白名单链接。
          if (rect.width >= window.innerWidth * 0.85 && bar !== document.documentElement) {
            bar.style.setProperty('display', 'none', 'important');
            return;
          }
        }
      }
    },

    dismissLoginModal() {
      const closeBtn = document.querySelector(
        '.bili-mini-close-icon, .login-tip .close-btn, .unlogin-popover .close'
      );
      if (closeBtn) {
        closeBtn.click();
      }
    },
  };

  // ============================================================================
  // 9. Shadow DOM 玻璃态控制面板 UI (完全样式隔离，零污染 B 站页面)
  // ============================================================================
  const PROJECT_URL = 'https://github.com/Daynight2U/bilipulse-userscript';
  const Discovery = {
    groups: [
      ['自然', '潮间带生物', '城市观鸟', '真菌延时摄影', '鲸落生态'],
      ['工程', '盾构机原理', '机械表拆解', '古桥营造', '芯片光刻'],
      ['人文', '敦煌壁画修复', '方言田野调查', '古地图史', '海上丝绸之路'],
      ['艺术', '定格动画幕后', '木刻版画', '电影拟音', '敦煌乐器复原'],
      ['生活', '旧家具翻新', '阳台堆肥', '面包发酵实验', '自行车维修'],
      ['科学', '引力波探测', '云室实验', '冰芯气候', '拓扑学入门'],
      ['运动', '攀岩读线', '帆船逆风航行', '飞盘战术', '定向越野'],
      ['职业', '灯塔守护人', '野生动物救助员', '调律师日常', '列车检修员']
    ],
    batch: [],
    getPrefs() {
      return Store.getDiscoveryPrefs();
    },
    addCustomTopic(category, topic) {
      const c = String(category || '自定义').trim().slice(0, 12);
      const t = String(topic || '').trim().slice(0, 24);
      if (!t) return false;
      const prefs = this.getPrefs();
      if (prefs.customTopics.some((item) => item.topic === t)) return false;
      prefs.customTopics.push({ category: c, topic: t });
      Store.saveDiscoveryPrefs(prefs);
      return true;
    },
    removeCustomTopic(topic) {
      const prefs = this.getPrefs();
      prefs.customTopics = prefs.customTopics.filter((item) => item.topic !== topic);
      Store.saveDiscoveryPrefs(prefs);
    },
    setFeedback(category, type) {
      const prefs = this.getPrefs();
      prefs.likedCategories = prefs.likedCategories.filter((c) => c !== category);
      prefs.dislikedCategories = prefs.dislikedCategories.filter((c) => c !== category);
      if (type === 'like') prefs.likedCategories.push(category);
      else if (type === 'dislike') prefs.dislikedCategories.push(category);
      Store.saveDiscoveryPrefs(prefs);
    },
    buildCategoryMap() {
      const map = new Map();
      for (const [category, ...topics] of this.groups) {
        map.set(category, [...topics]);
      }
      const prefs = this.getPrefs();
      for (const item of prefs.customTopics) {
        if (!item?.topic) continue;
        const cat = item.category || '自定义';
        if (!map.has(cat)) map.set(cat, []);
        const arr = map.get(cat);
        if (!arr.includes(item.topic)) arr.push(item.topic);
      }
      return map;
    },
    refresh() {
      const prefs = this.getPrefs();
      const map = this.buildCategoryMap();
      const previous = this.batch.map((item) => item.topic);
      const recentSet = new Set(prefs.recentTopics || []);
      const dislikedSet = new Set(prefs.dislikedCategories || []);
      const likedSet = new Set(prefs.likedCategories || []);

      const allCats = Array.from(map.keys());
      // 若过滤掉不感兴趣分类后仍至少有 4 个分类，则跳过不感兴趣分类
      const filteredCats = allCats.filter((c) => !dislikedSet.has(c));
      const baseCats = filteredCats.length >= 4 ? filteredCats : allCats;
      // 优先选择包含非上一批话题的分类，确保只有 1 个自定义话题的分类不会连续两批重复
      const nonRepeatCats = baseCats.filter((c) => (map.get(c) || []).some((t) => !previous.includes(t)));
      const candidateCats = nonRepeatCats.length >= 4 ? nonRepeatCats : baseCats;

      // 喜欢的分类加权（增加被抽中概率）
      const weightedPool = [];
      for (const c of candidateCats) {
        weightedPool.push(c);
        if (likedSet.has(c)) weightedPool.push(c);
      }

      const chosenCats = [];
      let safety = 0;
      while (chosenCats.length < 4 && safety++ < 100) {
        const pick = weightedPool[Math.floor(Math.random() * weightedPool.length)];
        if (!chosenCats.includes(pick)) chosenCats.push(pick);
      }

      this.batch = chosenCats.map((category) => {
        const topics = map.get(category) || [];
        // 严格排除上一批话题；再优先排除近期推荐过的话题
        const nonPrev = topics.filter((t) => !previous.includes(t));
        const base = nonPrev.length > 0 ? nonPrev : topics;
        const fresh = base.filter((t) => !recentSet.has(t));
        const finalChoices = fresh.length > 0 ? fresh : base;
        const topic = finalChoices[Math.floor(Math.random() * finalChoices.length)];
        return { category, topic };
      });

      const nextRecent = [...(prefs.recentTopics || []), ...this.batch.map((i) => i.topic)];
      prefs.recentTopics = nextRecent.slice(-12);
      Store.saveDiscoveryPrefs(prefs);
    },
    usage() {
      return GM_getValue('bp_local_usage', { days: 0, opens: 0, searches: 0 });
    },
    record(key) {
      const stats = this.usage();
      const day = new Date().toDateString();
      if (stats.last !== day) {
        stats.days++;
        stats.last = day;
      }
      stats[key]++;
      GM_setValue('bp_local_usage', stats);
      return stats;
    },
  };

  // ============================================================================
  // 9.1 Shadow DOM 样式表 (UI_STYLES)
  // ============================================================================
  const UI_STYLES = `
        :host {
          --bp-pink: #fb7299;
          --bp-pink-hover: #ff85a7;
          --bp-blue: #00aeec;
          --bp-bg: rgba(20, 22, 28, 0.92);
          --bp-surface: rgba(255, 255, 255, 0.06);
          --bp-surface-hover: rgba(255, 255, 255, 0.11);
          --bp-border: rgba(255, 255, 255, 0.12);
          --bp-text: #f3f4f6;
          --bp-muted: #9ca3af;
          --bp-green: #22c55e;
          --bp-amber: #f59e0b;
          --bp-red: #ef4444;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
          font-size: 13px;
          color: var(--bp-text);
          box-sizing: border-box;
        }
        *, *::before, *::after { box-sizing: border-box; }

        /* 悬浮胶囊（自动随美化包适配亮色水晶 / 暗色曜石毛玻璃） */
        .bp-pill {
          position: fixed;
          right: 16px;
          bottom: 92px;
          pointer-events: auto;
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 5px 11px 5px 6px;
          border-radius: 999px;
          background: rgba(18, 22, 34, 0.78);
          backdrop-filter: blur(18px) saturate(170%);
          -webkit-backdrop-filter: blur(18px) saturate(170%);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 8px 24px -4px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.10);
          cursor: pointer;
          user-select: none;
          transition: transform 0.2s ease, opacity 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
          color: #f3f4f6;
        }
        .bp-pill.light {
          background: rgba(255, 255, 255, 0.76);
          border: 1px solid rgba(15, 23, 42, 0.09);
          box-shadow: 0 6px 20px -4px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.92);
          color: #1e293b;
        }
        .bp-pill.light .bp-pill-count {
          color: #475569;
        }
        .bp-pill.light .bp-pill-avatar {
          border-color: rgba(15, 23, 42, 0.12);
        }
        .bp-pill:hover {
          transform: translateY(-1px) scale(1.02);
          border-color: rgba(251, 114, 153, 0.55);
          box-shadow: 0 10px 26px -4px rgba(15, 23, 42, 0.22);
        }
        .bp-pill.docked {
          opacity: 0.55;
          transform: translateX(48%);
        }
        .bp-pill.docked:hover {
          opacity: 1;
          transform: translateX(0);
        }
        .bp-pill.hidden {
          display: none;
        }
        .bp-pill-avatar {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          object-fit: cover;
          background: linear-gradient(135deg, var(--bp-pink), var(--bp-blue));
          border: 1.5px solid rgba(255,255,255,0.35);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          font-size: 11px;
          overflow: hidden;
          flex-shrink: 0;
        }
        .bp-pill-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .bp-pill-meta {
          display: flex;
          align-items: center;
          gap: 6px;
          font-variant-numeric: tabular-nums;
        }
        .bp-pill-speed {
          font-weight: 700;
          font-size: 12px;
          color: #fff;
          background: linear-gradient(135deg, var(--bp-pink), #f43f5e);
          padding: 2px 7px;
          border-radius: 999px;
          line-height: 1.3;
        }
        .bp-pill-count {
          font-size: 11px;
          color: #d1d5db;
        }

        /* 主抽屉面板 */
        .bp-drawer {
          position: fixed;
          top: 56px;
          right: 16px;
          width: 404px;
          max-width: calc(100vw - 24px);
          max-height: calc(100vh - 76px);
          pointer-events: auto;
          background: var(--bp-bg);
          backdrop-filter: blur(var(--bp-panel-blur, 20px)) saturate(165%);
          -webkit-backdrop-filter: blur(var(--bp-panel-blur, 20px)) saturate(165%);
          border: 1px solid var(--bp-border);
          border-radius: var(--bp-panel-r, 16px);
          box-shadow: 0 22px 64px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.1);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          opacity: 0;
          transform: translateY(-8px) scale(0.98);
          visibility: hidden;
          transition: opacity 0.18s ease, transform 0.2s cubic-bezier(0.2, 0.9, 0.3, 1), visibility 0.18s;
        }
        .bp-drawer.open {
          opacity: 1;
          transform: translateY(0) scale(1);
          visibility: visible;
        }

        .bp-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 14px 10px;
          border-bottom: 1px solid var(--bp-border);
          background: linear-gradient(180deg, rgba(251, 114, 153, 0.12), transparent);
        }
        .bp-brand {
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 700;
          font-size: 14px;
          letter-spacing: 0.2px;
        }
        .bp-brand-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: linear-gradient(135deg, var(--bp-pink), var(--bp-blue));
          box-shadow: 0 0 10px var(--bp-pink);
        }
        .bp-brand-ver {
          font-size: 10px;
          font-weight: 600;
          color: var(--bp-pink);
          background: rgba(251, 114, 153, 0.16);
          padding: 1px 6px;
          border-radius: 999px;
        }
        .bp-icon-btn {
          background: transparent;
          border: none;
          color: var(--bp-muted);
          width: 28px;
          height: 28px;
          border-radius: 8px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 15px;
          transition: background 0.15s, color 0.15s;
        }
        .bp-icon-btn:hover {
          background: var(--bp-surface-hover);
          color: #fff;
        }

        /* 导航 Tab */
        .bp-tabs {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 3px;
          padding: 7px 8px;
          border-bottom: 1px solid var(--bp-border);
          background: rgba(0, 0, 0, 0.18);
        }
        .bp-tab {
          background: transparent;
          border: none;
          color: var(--bp-muted);
          padding: 7px 2px;
          border-radius: 9px;
          cursor: pointer;
          font-size: 11.5px;
          font-weight: 600;
          transition: all 0.15s;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 3px;
          white-space: nowrap;
        }
        .bp-tab:hover {
          color: #fff;
          background: var(--bp-surface);
        }
        .bp-tab.active {
          color: #fff;
          background: linear-gradient(135deg, rgba(251, 114, 153, 0.9), rgba(244, 63, 94, 0.85));
          box-shadow: 0 4px 12px rgba(251, 114, 153, 0.28);
        }

        /* 内容区 */
        .bp-body {
          padding: 12px 14px 14px;
          overflow-y: auto;
          flex: 1;
          scrollbar-width: thin;
          scrollbar-color: rgba(255,255,255,0.2) transparent;
        }
        .bp-body::-webkit-scrollbar { width: 5px; }
        .bp-body::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.2);
          border-radius: 99px;
        }

        .bp-card {
          background: var(--bp-surface);
          border: 1px solid var(--bp-border);
          border-radius: 12px;
          padding: 11px 12px;
          margin-bottom: 10px;
        }
        .bp-card-title {
          font-size: 12px;
          font-weight: 700;
          color: #e5e7eb;
          margin-bottom: 8px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .bp-btn {
          border: 1px solid var(--bp-border);
          background: var(--bp-surface);
          color: #f3f4f6;
          padding: 6px 11px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
        }
        .bp-btn:hover {
          background: var(--bp-surface-hover);
          border-color: rgba(255,255,255,0.24);
        }
        .bp-btn-primary {
          background: linear-gradient(135deg, var(--bp-pink), #f43f5e);
          border-color: transparent;
          color: #fff;
        }
        .bp-btn-primary:hover {
          background: linear-gradient(135deg, var(--bp-pink-hover), #fb7185);
        }
        .bp-btn-blue {
          background: rgba(0, 174, 236, 0.18);
          border-color: rgba(0, 174, 236, 0.45);
          color: #7dd3fc;
        }
        .bp-btn-blue:hover {
          background: rgba(0, 174, 236, 0.3);
          color: #fff;
        }
        .bp-btn-danger {
          background: rgba(239, 68, 68, 0.16);
          border-color: rgba(239, 68, 68, 0.4);
          color: #fca5a5;
        }
        .bp-btn-danger:hover {
          background: rgba(239, 68, 68, 0.3);
          color: #fff;
        }
        .bp-btn-sm {
          padding: 4px 8px;
          font-size: 11px;
          border-radius: 7px;
        }

        .bp-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .bp-btn-group {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        /* 分段选择 */
        .bp-segment {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 4px;
          background: rgba(0, 0, 0, 0.3);
          padding: 3px;
          border-radius: 9px;
          border: 1px solid var(--bp-border);
        }
        .bp-seg-btn {
          border: none;
          background: transparent;
          color: var(--bp-muted);
          padding: 6px 8px;
          border-radius: 7px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s;
        }
        .bp-seg-btn.active {
          background: rgba(0, 174, 236, 0.24);
          color: #e0f2fe;
          box-shadow: 0 0 0 1px rgba(0, 174, 236, 0.5) inset;
        }

        /* 账号卡片 */
        .bp-acc-list {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .bp-acc-item {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 9px 10px;
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid rgba(255, 255, 255, 0.08);
          cursor: pointer;
          transition: all 0.16s;
          position: relative;
        }
        .bp-acc-item:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: rgba(251, 114, 153, 0.45);
        }
        .bp-acc-item.active {
          background: linear-gradient(135deg, rgba(251, 114, 153, 0.18), rgba(0, 174, 236, 0.12));
          border-color: var(--bp-pink);
          box-shadow: 0 4px 16px rgba(251, 114, 153, 0.14);
        }
        .bp-acc-avatar {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          object-fit: cover;
          background: rgba(255,255,255,0.1);
          flex-shrink: 0;
          border: 2px solid rgba(255,255,255,0.15);
        }
        .bp-acc-item.active .bp-acc-avatar {
          border-color: var(--bp-pink);
        }
        .bp-acc-info {
          flex: 1;
          min-width: 0;
        }
        .bp-acc-name-row {
          display: flex;
          align-items: center;
          gap: 5px;
          margin-bottom: 3px;
        }
        .bp-acc-name {
          font-weight: 700;
          font-size: 13px;
          color: #fff;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .bp-badge {
          font-size: 10px;
          font-weight: 700;
          padding: 1px 5px;
          border-radius: 5px;
          flex-shrink: 0;
        }
        .bp-badge-vip {
          background: linear-gradient(135deg, #fb7299, #ec4899);
          color: #fff;
        }
        .bp-badge-lv {
          background: rgba(0, 174, 236, 0.22);
          color: #7dd3fc;
        }
        .bp-badge-active {
          background: rgba(34, 197, 94, 0.22);
          color: #86efac;
        }
        .bp-badge-expired {
          background: rgba(239, 68, 68, 0.25);
          color: #fca5a5;
        }
        .bp-badge-key {
          background: rgba(255, 255, 255, 0.08);
          color: var(--bp-muted);
          font-family: ui-monospace, SFMono-Regular, monospace;
        }
        .bp-acc-sub {
          font-size: 11px;
          color: var(--bp-muted);
          display: flex;
          align-items: center;
          gap: 8px;
          font-variant-numeric: tabular-nums;
        }
        .bp-acc-actions {
          display: flex;
          align-items: center;
          gap: 2px;
        }

        /* 二维码区 */
        .bp-qr-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          padding: 12px;
          border-radius: 12px;
          background: rgba(0, 0, 0, 0.34);
          border: 1px solid rgba(0, 174, 236, 0.35);
          margin-bottom: 10px;
        }
        .bp-qr-canvas-wrap {
          background: #fff;
          padding: 8px;
          border-radius: 12px;
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
          line-height: 0;
        }
        .bp-qr-status {
          font-size: 12px;
          text-align: center;
          color: #e5e7eb;
          line-height: 1.4;
        }
        .bp-qr-status.scanned { color: #86efac; font-weight: 700; }
        .bp-qr-status.expired { color: #fca5a5; }

        /* 倍速大字与滑块 */
        .bp-speed-hero {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 10px;
        }
        .bp-speed-readout {
          font-size: 32px;
          font-weight: 800;
          letter-spacing: -0.5px;
          font-variant-numeric: tabular-nums;
          background: linear-gradient(135deg, #fff 30%, var(--bp-pink));
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        .bp-slider {
          width: 100%;
          accent-color: var(--bp-pink);
          cursor: pointer;
          height: 6px;
        }
        .bp-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 8px;
        }
        .bp-chip {
          position: relative;
          border: 1px solid var(--bp-border);
          background: rgba(255, 255, 255, 0.05);
          color: #e5e7eb;
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          cursor: pointer;
          transition: all 0.14s;
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }
        .bp-chip:hover {
          background: rgba(255, 255, 255, 0.12);
          border-color: var(--bp-pink);
        }
        .bp-chip.active {
          background: var(--bp-pink);
          border-color: var(--bp-pink);
          color: #fff;
        }
        .bp-chip-del {
          font-size: 11px;
          opacity: 0.6;
          margin-left: 2px;
        }
        .bp-chip-del:hover {
          opacity: 1;
          color: #fecdd3;
        }

        /* 表单元素 */
        .bp-input, .bp-select, .bp-textarea {
          background: rgba(0, 0, 0, 0.34);
          border: 1px solid var(--bp-border);
          color: #fff;
          border-radius: 8px;
          padding: 6px 9px;
          font-size: 12px;
          outline: none;
          font-family: inherit;
        }
        .bp-input:focus, .bp-select:focus, .bp-textarea:focus {
          border-color: var(--bp-blue);
        }
        .bp-textarea {
          width: 100%;
          min-height: 68px;
          resize: vertical;
        }

        /* 开关项 */
        .bp-toggle-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 7px 0;
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          gap: 10px;
        }
        .bp-toggle-row:last-child { border-bottom: none; padding-bottom: 0; }
        .bp-toggle-label {
          font-size: 12.5px;
          color: #e5e7eb;
        }
        .bp-toggle-desc {
          font-size: 11px;
          color: var(--bp-muted);
          margin-top: 2px;
        }
        .bp-switch {
          position: relative;
          width: 36px;
          height: 20px;
          flex-shrink: 0;
        }
        .bp-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }
        .bp-switch-slider {
          position: absolute;
          inset: 0;
          background: rgba(255, 255, 255, 0.16);
          border-radius: 99px;
          cursor: pointer;
          transition: 0.18s;
        }
        .bp-switch-slider::before {
          content: "";
          position: absolute;
          width: 14px;
          height: 14px;
          left: 3px;
          top: 3px;
          background: #fff;
          border-radius: 50%;
          transition: 0.18s;
        }
        .bp-switch input:checked + .bp-switch-slider {
          background: var(--bp-pink);
        }
        .bp-switch input:checked + .bp-switch-slider::before {
          transform: translateX(16px);
        }

        /* 书签列表 */
        .bp-bm-list {
          display: flex;
          flex-direction: column;
          gap: 5px;
          max-height: 140px;
          overflow-y: auto;
          margin-top: 8px;
        }
        .bp-bm-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 5px 8px;
          border-radius: 7px;
          background: rgba(255, 255, 255, 0.04);
          cursor: pointer;
          font-size: 12px;
        }
        .bp-bm-item:hover { background: rgba(0, 174, 236, 0.18); }
        .bp-bm-time {
          color: var(--bp-blue);
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }
        .bp-bm-note {
          flex: 1;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        /* 提示胶囊 Toast & OSD */
        .bp-toast-stack {
          position: fixed;
          top: 20px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          pointer-events: none;
          z-index: 2147483645;
        }
        .bp-toast {
          padding: 9px 16px;
          border-radius: 10px;
          background: rgba(17, 24, 39, 0.94);
          border: 1px solid rgba(255, 255, 255, 0.14);
          color: #fff;
          font-size: 12.5px;
          font-weight: 600;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.42);
          backdrop-filter: blur(12px);
          animation: bpFadeIn 0.18s ease;
        }
        .bp-toast.success { border-color: rgba(34, 197, 94, 0.6); color: #dcfce7; }
        .bp-toast.warn { border-color: rgba(245, 158, 11, 0.6); color: #fef3c7; }
        .bp-toast.error { border-color: rgba(239, 68, 68, 0.65); color: #fee2e2; }

        .bp-osd {
          position: fixed;
          top: 14%;
          left: 50%;
          transform: translateX(-50%) scale(0.95);
          padding: 8px 18px;
          border-radius: 999px;
          background: rgba(15, 18, 25, 0.82);
          border: 1px solid rgba(251, 114, 153, 0.5);
          color: #fff;
          font-size: 15px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          backdrop-filter: blur(10px);
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.16s ease, transform 0.16s ease;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
        }
        .bp-osd.show {
          opacity: 1;
          transform: translateX(-50%) scale(1);
        }

        /* 模态弹窗（防误点退出提醒） */
        .bp-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.6);
          backdrop-filter: blur(4px);
          pointer-events: auto;
          display: none;
          align-items: center;
          justify-content: center;
          z-index: 2147483646;
        }
        .bp-modal-backdrop.open { display: flex; }
        .bp-modal {
          width: 390px;
          max-width: calc(100vw - 28px);
          background: #181b22;
          border: 1px solid rgba(251, 114, 153, 0.45);
          border-radius: 16px;
          padding: 18px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
        }
        .bp-modal h3 {
          margin: 0 0 8px;
          font-size: 15px;
          color: #fff;
        }
        .bp-modal p {
          margin: 0 0 14px;
          font-size: 12.5px;
          line-height: 1.6;
          color: #d1d5db;
        }

        .bp-alert {
          padding: 8px 10px;
          border-radius: 9px;
          font-size: 11.5px;
          line-height: 1.5;
          margin-bottom: 10px;
          background: rgba(245, 158, 11, 0.15);
          border: 1px solid rgba(245, 158, 11, 0.4);
          color: #fde68a;
        }
        .bp-muted { color: var(--bp-muted); font-size: 11.5px; }
        .bp-kbd {
          display: inline-block;
          padding: 1px 6px;
          border-radius: 5px;
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.18);
          font-family: ui-monospace, SFMono-Regular, monospace;
          font-size: 11px;
          color: #f9fafb;
        }
        .bp-filter-row {
          display: grid;
          grid-template-columns: 64px 1fr 42px;
          align-items: center;
          gap: 8px;
          margin-bottom: 6px;
          font-size: 12px;
        }

        /* 美化主题色卡网格 */
        .bp-preset-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px;
          margin-top: 6px;
        }
        .bp-preset-card {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 9px;
          border-radius: 11px;
          border: 1px solid var(--bp-border);
          background: rgba(255, 255, 255, 0.04);
          cursor: pointer;
          transition: all 0.16s;
          text-align: left;
          color: var(--bp-text);
        }
        .bp-preset-card:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: rgba(251, 114, 153, 0.5);
        }
        .bp-preset-card.active {
          border-color: var(--bp-pink);
          background: rgba(251, 114, 153, 0.16);
          box-shadow: 0 4px 14px rgba(251, 114, 153, 0.2);
        }
        .bp-preset-swatch {
          width: 26px;
          height: 26px;
          border-radius: 8px;
          flex-shrink: 0;
          border: 1px solid rgba(255, 255, 255, 0.35);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.5);
        }
        .bp-preset-name {
          font-size: 12px;
          font-weight: 700;
          line-height: 1.25;
        }
        .bp-preset-desc {
          font-size: 10px;
          color: var(--bp-muted);
          margin-top: 2px;
          line-height: 1.25;
        }

        /* 下载进度条 */
        .bp-progress-track {
          width: 100%;
          height: 7px;
          border-radius: 99px;
          background: rgba(255, 255, 255, 0.1);
          overflow: hidden;
          margin: 8px 0 6px;
        }
        .bp-progress-fill {
          height: 100%;
          border-radius: 99px;
          background: linear-gradient(90deg, var(--bp-blue), var(--bp-pink));
          transition: width 0.18s ease;
        }
        .bp-dl-field {
          margin-bottom: 8px;
        }
        .bp-dl-field label {
          display: block;
          font-size: 11.5px;
          color: var(--bp-muted);
          margin-bottom: 4px;
        }
        .bp-dl-field select {
          width: 100%;
        }

        /* 批量下载队列 */
        .bp-batch-groups {
          display: flex;
          gap: 6px;
          margin-bottom: 8px;
          flex-wrap: wrap;
        }
        .bp-batch-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          flex-wrap: wrap;
          margin-bottom: 7px;
        }
        .bp-batch-list {
          max-height: 215px;
          overflow-y: auto;
          border: 1px solid var(--bp-border);
          border-radius: 10px;
          padding: 4px;
          background: rgba(0, 0, 0, 0.18);
          display: flex;
          flex-direction: column;
          gap: 3px;
          margin-bottom: 8px;
          scrollbar-width: thin;
        }
        .bp-batch-item {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 5px 6px;
          border-radius: 7px;
          cursor: pointer;
          transition: background 0.14s ease;
          font-size: 11.5px;
          color: var(--bp-text);
          min-width: 0;
        }
        .bp-batch-item:hover {
          background: rgba(255, 255, 255, 0.08);
        }
        .bp-batch-item.is-current {
          background: rgba(0, 174, 236, 0.14);
          box-shadow: inset 2px 0 0 var(--bp-blue);
        }
        .bp-batch-item input[type="checkbox"] {
          margin: 0;
          accent-color: var(--bp-pink);
          flex-shrink: 0;
          cursor: pointer;
        }
        .bp-batch-badge {
          font-size: 10px;
          padding: 1px 5px;
          border-radius: 5px;
          background: rgba(255, 255, 255, 0.1);
          color: #e5e7eb;
          flex-shrink: 0;
          font-variant-numeric: tabular-nums;
        }
        .bp-batch-title {
          flex: 1;
          min-width: 0;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .bp-batch-vip {
          font-size: 9.5px;
          padding: 1px 4px;
          border-radius: 4px;
          background: rgba(251, 114, 153, 0.25);
          color: #fbcfe8;
          flex-shrink: 0;
        }
        .bp-batch-dur {
          font-size: 10.5px;
          color: var(--bp-muted);
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }
        .bp-batch-status {
          font-size: 10px;
          padding: 1px 5px;
          border-radius: 99px;
          background: rgba(255, 255, 255, 0.08);
          color: var(--bp-muted);
          flex-shrink: 0;
          white-space: nowrap;
        }
        .bp-batch-status:empty {
          display: none;
        }
        .bp-batch-status.is-run {
          background: rgba(0, 174, 236, 0.22);
          color: #bae6fd;
        }
        .bp-batch-status.is-done {
          background: rgba(34, 197, 94, 0.2);
          color: #bbf7d0;
        }
        .bp-batch-status.is-err {
          background: rgba(239, 68, 68, 0.22);
          color: #fecaca;
        }

        @keyframes bpFadeIn {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `;

  const UIManager = {
    host: null,
    shadow: null,
    drawerOpen: false,
    activeTab: 'accounts', // 'accounts' | 'speed' | 'download' | 'beauty' | 'more'
    moreSubTab: 'lab', // 'lab' | 'settings' | 'discover'
    qrViewOpen: false,
    manualImportOpen: false,
    editingAliasUid: null,
    osdTimer: null,

    init() {
      if (document.getElementById('bilipulse-host')) return;

      this.host = document.createElement('div');
      this.host.id = 'bilipulse-host';
      this.host.style.cssText = 'all: initial; position: fixed; z-index: 2147483640; top: 0; left: 0; pointer-events: none;';
      document.documentElement.appendChild(this.host);

      this.shadow = this.host.attachShadow({ mode: 'open' });
      this.renderShell();
      this.bindGlobalUiEvents();
      this.restorePillPosition();
      this.refreshAll();

      // 兼容真正全屏模式：进入全屏时自动将 Shadow DOM 宿主挂载到全屏顶层容器内
      const syncFullscreenMount = () => {
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        const targetParent = fsEl || document.documentElement;
        if (this.host && this.host.parentNode !== targetParent) {
          targetParent.appendChild(this.host);
        }
        this.syncPillVisibility();
      };
      syncFullscreenMount();
      document.addEventListener('fullscreenchange', syncFullscreenMount);
      document.addEventListener('webkitfullscreenchange', syncFullscreenMount);

      // 注册油猴扩展菜单入口
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand('🚀 打开 BiliPulse 控制面板 (Alt+B)', () => this.openDrawerTab('accounts'));
        GM_registerMenuCommand('🧭 破茧探索', () => {
          this.moreSubTab = 'discover';
          this.openDrawerTab('more');
        });
        GM_registerMenuCommand('👥 快速切换账号 (Alt+Q)', () => this.openDrawerTab('accounts'));
        GM_registerMenuCommand('⬇️ 下载当前音视频 (Alt+D)', () => this.openDrawerTab('download'));
        GM_registerMenuCommand('✨ 圆角毛玻璃美化包', () => this.openDrawerTab('beauty'));
        GM_registerMenuCommand('⚡ 自定义倍速面板', () => this.openDrawerTab('speed'));
        GM_registerMenuCommand('🎨 快速开关圆角毛玻璃', () => {
          const s = Store.getSettings();
          Store.saveSettings({ glassEnabled: !s.glassEnabled });
          ThemePack.apply();
          this.refreshAll();
          this.toast(s.glassEnabled ? '已关闭圆角毛玻璃美化' : '✨ 已开启圆角毛玻璃美化', 'info');
        });
        GM_registerMenuCommand('👁️ 显示/隐藏悬浮胶囊', () => {
          const s = Store.getSettings();
          Store.saveSettings({ pillHidden: !s.pillHidden });
          this.refreshAll();
        });
        GM_registerMenuCommand('⭐ GitHub 点 Star / 反馈建议', () => {
          window.open(PROJECT_URL, '_blank', 'noopener');
        });
      }
    },

    syncPanelTheme() {
      if (!this.host) return;
      const s = Store.getSettings();
      const radius = s.glassEnabled ? Math.max(10, Math.min(24, Number(s.glassRadius) || 14)) : 14;
      const blur = s.glassEnabled ? Math.max(10, Math.min(30, Number(s.glassBlur) || 20)) : 20;
      const useLightPill = s.glassEnabled && !ThemePack.isDarkActive(s);
      this.host.style.setProperty('--bp-panel-r', `${radius}px`);
      this.host.style.setProperty('--bp-panel-blur', `${blur}px`);
      this.shadow?.getElementById('bp-pill')?.classList.toggle('light', useLightPill);
    },

    getStyles() {
      return UI_STYLES;
    },

    renderShell() {
      this.shadow.innerHTML = `
        <style>${this.getStyles()}</style>
        <div class="bp-toast-stack" id="bp-toasts"></div>
        <div class="bp-osd" id="bp-osd"></div>

        <div class="bp-pill" id="bp-pill" title="点击打开 BiliPulse (Alt+B) · 可拖动位置">
          <div class="bp-pill-avatar" id="bp-pill-avatar">B</div>
          <div class="bp-pill-meta">
            <span class="bp-pill-speed" id="bp-pill-speed">1.0x</span>
            <span class="bp-pill-count" id="bp-pill-count">多号</span>
          </div>
        </div>

        <div class="bp-drawer" id="bp-drawer">
          <div class="bp-header">
            <div class="bp-brand">
              <span class="bp-brand-dot"></span>
              <span>${APP_NAME}</span>
              <span class="bp-brand-ver">Pro</span>
            </div>
            <div>
              <button class="bp-icon-btn" id="bp-btn-close" title="关闭面板 (Alt+B)">✕</button>
            </div>
          </div>
          <div class="bp-tabs" id="bp-tabs">
            <button class="bp-tab active" data-tab="accounts">👥 多号</button>
            <button class="bp-tab" data-tab="speed">⚡ 倍速</button>
            <button class="bp-tab" data-tab="download">⬇️ 下载</button>
            <button class="bp-tab" data-tab="beauty">✨ 美化</button>
            <button class="bp-tab" data-tab="more">🎬 更多</button>
          </div>
          <div class="bp-body" id="bp-body"></div>
        </div>

        <div class="bp-modal-backdrop" id="bp-logout-modal">
          <div class="bp-modal">
            <h3>🛡️ 已拦截官方「退出登录」</h3>
            <p>
              点击 B 站原生「退出登录」会向服务器注销当前账号的 <b>SESSDATA</b>，导致该账号在多账号库中失效！<br/>
              如果你想切换账号或添加新号，推荐使用下方无损方式：
            </p>
            <div class="bp-btn-group" style="flex-direction: column;">
              <button class="bp-btn bp-btn-primary" id="bp-guard-open-switcher">👥 打开 BiliPulse 无感切换 / 扫码添号（推荐）</button>
              <button class="bp-btn bp-btn-blue" id="bp-guard-local-clear">🧹 仅清除本地 Cookie 去登新号（原号不掉线）</button>
              <button class="bp-btn bp-btn-danger" id="bp-guard-force-logout">仍然执行官方彻底退出</button>
              <button class="bp-btn" id="bp-guard-cancel">取消</button>
            </div>
          </div>
        </div>
      `;
    },

    bindGlobalUiEvents() {
      const pill = this.shadow.getElementById('bp-pill');
      const closeBtn = this.shadow.getElementById('bp-btn-close');
      const tabs = this.shadow.getElementById('bp-tabs');

      // 支持拖动悬浮胶囊，区分拖动与点击
      let dragging = false;
      let moved = false;
      let startX = 0;
      let startY = 0;
      let origRight = 16;
      let origBottom = 92;

      pill.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        const rect = pill.getBoundingClientRect();
        origRight = window.innerWidth - rect.right;
        origBottom = window.innerHeight - rect.bottom;
        pill.setPointerCapture(e.pointerId);
      });

      pill.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
        if (!moved) return;
        const newRight = Math.max(8, Math.min(window.innerWidth - 90, origRight - dx));
        const newBottom = Math.max(12, Math.min(window.innerHeight - 50, origBottom - dy));
        pill.style.right = `${newRight}px`;
        pill.style.bottom = `${newBottom}px`;
      });

      pill.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        if (moved) {
          Store.saveUiPos({
            right: parseFloat(pill.style.right) || 16,
            bottom: parseFloat(pill.style.bottom) || 92,
          });
        } else {
          this.toggleDrawer();
        }
      });

      closeBtn.addEventListener('click', () => this.closeDrawer());

      tabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.bp-tab');
        if (!btn) return;
        const tab = btn.dataset.tab;
        if (tab) {
          if (this.activeTab === 'accounts' && tab !== 'accounts') {
            AccountManager.stopQrLogin();
            this.qrViewOpen = false;
          }
          this.activeTab = tab;
          this.renderActiveTab();
        }
      });

      // 点击页面空白处可关闭抽屉（扫码中不误关）
      document.addEventListener('mousedown', (e) => {
        if (!this.drawerOpen || this.qrViewOpen) return;
        if (e.target === this.host || e.composedPath().includes(this.host)) return;
        this.closeDrawer();
      });
    },

    restorePillPosition() {
      const pos = Store.getUiPos();
      const pill = this.shadow.getElementById('bp-pill');
      if (pos && pill) {
        pill.style.right = `${Math.max(8, Math.min(window.innerWidth - 90, pos.right))}px`;
        pill.style.bottom = `${Math.max(12, Math.min(window.innerHeight - 50, pos.bottom))}px`;
      }
    },

    toggleDrawer() {
      if (this.drawerOpen) this.closeDrawer();
      else this.openDrawerTab(this.activeTab);
    },

    openDrawerTab(tab = 'accounts') {
      if (tab !== 'accounts' && this.qrViewOpen) {
        AccountManager.stopQrLogin();
        this.qrViewOpen = false;
      }
      this.activeTab = tab;
      const opening = !this.drawerOpen;
      this.drawerOpen = true;
      this.shadow.getElementById('bp-drawer').classList.add('open');
      const stats = opening ? Discovery.record('opens') : null;
      this.renderActiveTab();
      if (stats?.days >= 3 && !document.fullscreenElement && document.visibilityState === 'visible'
          && !GM_getValue('bp_star_prompt_seen', false)) {
        this.showStarPrompt();
      }
    },

    showStarPrompt() {
      const dialog = document.createElement('dialog');
      dialog.style.cssText = 'pointer-events:auto;background:#192237;color:white;border:1px solid #44506a;border-radius:16px;padding:22px;max-width:min(320px,80vw);font:14px/1.7 system-ui';
      dialog.setAttribute('aria-label', '支持 BiliPulse');
      dialog.innerHTML = `
        <strong style="font-size:17px">喜欢 BiliPulse 吗？</strong>
        <p>如果它帮到了你，欢迎去 GitHub 点一颗 Star。这个提示只出现一次。</p>
        <button class="bp-btn" autofocus>不用了</button>
        <a class="bp-btn" style="background:#036998;text-decoration:none" href="${PROJECT_URL}" target="_blank" rel="noopener noreferrer">去 GitHub ⭐</a>`;
      dialog.querySelectorAll('button,a').forEach(el => el.onclick = () => dialog.close());
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      this.shadow.appendChild(dialog);
      dialog.showModal();
      GM_setValue('bp_star_prompt_seen', true);
    },

    closeDrawer() {
      this.drawerOpen = false;
      AccountManager.stopQrLogin();
      this.qrViewOpen = false;
      this.shadow.getElementById('bp-drawer').classList.remove('open');
    },

    openLogoutGuardModal(origEl) {
      const backdrop = this.shadow.getElementById('bp-logout-modal');
      backdrop.classList.add('open');

      const close = () => backdrop.classList.remove('open');
      this.shadow.getElementById('bp-guard-cancel').onclick = close;
      this.shadow.getElementById('bp-guard-open-switcher').onclick = () => {
        close();
        this.openDrawerTab('accounts');
      };
      this.shadow.getElementById('bp-guard-local-clear').onclick = () => {
        close();
        AccountManager.clearLocalSessionOnly();
      };
      this.shadow.getElementById('bp-guard-force-logout').onclick = () => {
        close();
        if (origEl) {
          origEl.dataset.bpAllowLogout = '1';
          origEl.click();
          setTimeout(() => delete origEl.dataset.bpAllowLogout, 500);
        }
      };
    },

    toast(message, type = 'info') {
      const stack = this.shadow?.getElementById('bp-toasts');
      if (!stack) return;
      const el = document.createElement('div');
      el.className = `bp-toast ${type}`;
      el.textContent = message;
      stack.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.25s';
        setTimeout(() => el.remove(), 260);
      }, 2800);
    },

    showPlayerOsd(text) {
      const osd = this.shadow?.getElementById('bp-osd');
      if (!osd) return;
      osd.textContent = text;
      osd.classList.add('show');
      if (this.osdTimer) clearTimeout(this.osdTimer);
      this.osdTimer = setTimeout(() => {
        osd.classList.remove('show');
      }, 950);
    },

    refreshAll() {
      this.updatePill();
      if (this.drawerOpen) {
        this.renderActiveTab();
      }
    },

    syncPillVisibility(settings = Store.getSettings()) {
      const hidden = settings.pillHidden || (settings.hidePillFullscreen && PlayerEngine.isFullscreenMode());
      this.shadow?.getElementById('bp-pill')?.classList.toggle('hidden', Boolean(hidden));
    },

    updatePill() {
      if (!this.shadow) return;
      const settings = Store.getSettings();
      const pill = this.shadow.getElementById('bp-pill');
      const avatarEl = this.shadow.getElementById('bp-pill-avatar');
      const speedEl = this.shadow.getElementById('bp-pill-speed');
      const countEl = this.shadow.getElementById('bp-pill-count');

      pill.classList.toggle('docked', Boolean(settings.autoDockPill));
      this.syncPillVisibility(settings);

      const accounts = Store.getAccounts();
      const activeUid = Store.getActiveUid();
      const activeAcc = accounts.find((a) => String(a.uid) === activeUid);
      const face = activeAcc?.face || AccountManager.currentNav?.face || '';
      const name = activeAcc?.alias || activeAcc?.uname || AccountManager.currentNav?.uname || 'B';

      if (face) {
        avatarEl.innerHTML = `<img src="${escapeHtml(face)}" referrerpolicy="no-referrer" alt="" />`;
      } else {
        avatarEl.textContent = name.slice(0, 1).toUpperCase();
      }

      speedEl.textContent = SpeedUtils.format(PlayerEngine.activeSpeed);
      countEl.textContent = accounts.length > 0 ? `${accounts.length}号` : '多号';
    },

    renderActiveTab() {
      if (!this.shadow) return;
      this.shadow.querySelectorAll('.bp-tab').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
      });
      const body = this.shadow.getElementById('bp-body');
      if (this.activeTab === 'accounts') this.renderAccountsTab(body);
      else if (this.activeTab === 'speed') this.renderSpeedTab(body);
      else if (this.activeTab === 'download') this.renderDownloadTab(body);
      else if (this.activeTab === 'beauty') this.renderBeautyTab(body);
      else if (this.activeTab === 'more') this.renderMoreTab(body);
    },

    // ---------- Tab 1: 多账号无感切换 ----------
    renderAccountsTab(body) {
      const settings = Store.getSettings();
      const accounts = Store.getAccounts();
      const activeUid = Store.getActiveUid();
      const cookieOk = CookieBridge.isSupported();
      const qrCanvas = this.qrViewOpen && body.querySelector('#bp-qr-canvas');
      const qrStatus = this.qrViewOpen && body.querySelector('#bp-qr-status');

      body.innerHTML = `
        ${!cookieOk ? `
          <div class="bp-alert">
            ⚠️ 检测到当前油猴管理器未开放 <code>GM_cookie</code>（无法读写 B 站 HttpOnly <code>SESSDATA</code>）。请使用 <b>Tampermonkey 5.0+</b> 或 <b>ScriptCat（脚本猫）</b> 以启用无感多账号秒切！
          </div>
        ` : ''}

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔄 切号模式</span>
            <span class="bp-muted">快捷键 <span class="bp-kbd">Alt+1~9</span></span>
          </div>
          <div class="bp-segment">
            <button class="bp-seg-btn ${settings.switchMode === 'silent' ? 'active' : ''}" data-mode="silent">⚡ 零打断静默切</button>
            <button class="bp-seg-btn ${settings.switchMode === 'reload' ? 'active' : ''}" data-mode="reload">🔄 保进度重载切</button>
          </div>
          <div class="bp-muted" style="margin-top: 6px; line-height: 1.45;">
            ${
              settings.switchMode === 'silent'
                ? '不刷新页面、视频一帧不停！立即切换全站 Cookie 与新开页身份。如需同步当前页大会员画质，点下方「保进度刷新」即可。'
                : '切换后自动记忆当前视频进度、倍速与宽屏状态并刷新，整页画质/三连/评论区 100% 彻底同步。'
            }
          </div>
        </div>

        <div class="bp-btn-group" style="margin-bottom: 10px;">
          <button class="bp-btn bp-btn-primary" id="bp-acc-qr-btn" style="flex:1;">📱 扫码添加新号 (不踢当前号)</button>
          <button class="bp-btn bp-btn-blue" id="bp-acc-capture-btn" title="把当前已登录的账号保存到库中">💾 保存当前</button>
        </div>

        ${this.qrViewOpen ? `
          <div class="bp-qr-box" id="bp-qr-box">
            <div class="bp-row" style="width: 100%;">
              <span style="font-weight:700; font-size:12.5px;">📱 独立扫码添加账号</span>
              <div>
                <button class="bp-btn bp-btn-sm" id="bp-qr-refresh">🔄 刷新码</button>
                <button class="bp-btn bp-btn-sm" id="bp-qr-close">收起</button>
              </div>
            </div>
            <div class="bp-qr-canvas-wrap">
              <canvas id="bp-qr-canvas" width="188" height="188"></canvas>
            </div>
            <div class="bp-qr-status" id="bp-qr-status">正在生成二维码...</div>
          </div>
        ` : ''}

        ${this.manualImportOpen ? `
          <div class="bp-card" id="bp-import-box">
            <div class="bp-card-title">
              <span>🔑 手动导入 Cookie / JSON 备份</span>
              <button class="bp-icon-btn" id="bp-import-close" style="width:22px;height:22px;">✕</button>
            </div>
            <input class="bp-input" id="bp-import-alias" placeholder="备注名（可选，如：大会员主号 / 学习小号）" style="width:100%; margin-bottom:6px;" />
            <textarea class="bp-textarea" id="bp-import-text" placeholder="粘贴 Cookie 字符串（含 SESSDATA=...; bili_jct=...; DedeUserID=...）或之前导出的 JSON 备份"></textarea>
            <div class="bp-btn-group" style="margin-top:8px; justify-content:flex-end;">
              <button class="bp-btn bp-btn-sm" id="bp-export-json">📤 导出账号库 JSON</button>
              <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-import-confirm">导入保存</button>
            </div>
          </div>
        ` : ''}

        <div class="bp-card">
          <div class="bp-card-title">
            <span>👥 已在线账号库 (${accounts.length})</span>
            <div style="display:flex; gap:4px;">
              <button class="bp-btn bp-btn-sm" id="bp-acc-verify-all" title="检测所有账号登录态是否有效">🩺 检测</button>
              <button class="bp-btn bp-btn-sm" id="bp-acc-import-toggle" title="导入导出备份">📦 备份</button>
            </div>
          </div>

          ${accounts.length === 0 ? `
            <div style="text-align:center; padding: 18px 8px; color: var(--bp-muted);">
              还没有保存账号哦～<br/>点击上方 <b>「💾 保存当前」</b> 或 <b>「📱 扫码添加新号」</b> 即可开始无感秒切！
            </div>
          ` : `
            <div class="bp-acc-list">
              ${accounts
                .map((acc, idx) => {
                  const isActive = String(acc.uid) === activeUid;
                  const displayName = acc.alias || acc.uname || `UID_${acc.uid}`;
                  const isEditing = this.editingAliasUid === String(acc.uid);
                  return `
                    <div class="bp-acc-item ${isActive ? 'active' : ''}" data-uid="${escapeHtml(acc.uid)}">
                      <img class="bp-acc-avatar" src="${escapeHtml(acc.face || 'https://i0.hdslb.com/bfs/face/member/noface.jpg')}" referrerpolicy="no-referrer" alt="" />
                      <div class="bp-acc-info">
                        ${isEditing ? `
                          <div style="display:flex; gap:4px; margin-bottom:4px;" data-stop="1">
                            <input class="bp-input bp-alias-input" data-uid="${escapeHtml(acc.uid)}" value="${escapeHtml(acc.alias || '')}" placeholder="输入备注名" style="flex:1; padding:3px 6px;" />
                            <button class="bp-btn bp-btn-primary bp-btn-sm bp-alias-save" data-uid="${escapeHtml(acc.uid)}">存</button>
                          </div>
                        ` : `
                          <div class="bp-acc-name-row">
                            <span class="bp-acc-name" title="${escapeHtml(acc.uname)}">${escapeHtml(displayName)}</span>
                            ${isActive ? '<span class="bp-badge bp-badge-active">当前</span>' : ''}
                            ${acc.vipStatus ? `<span class="bp-badge bp-badge-vip">${escapeHtml(acc.vipLabel || '大会员')}</span>` : ''}
                            ${acc.status === 'expired' ? '<span class="bp-badge bp-badge-expired">已过期</span>' : ''}
                            ${idx < 9 ? `<span class="bp-badge bp-badge-key">Alt+${idx + 1}</span>` : ''}
                          </div>
                        `}
                        <div class="bp-acc-sub">
                          <span class="bp-badge bp-badge-lv">Lv${acc.level ?? 0}</span>
                          <span>UID:${escapeHtml(acc.uid)}</span>
                          ${acc.money !== null && acc.money !== undefined ? `<span>🪙${acc.money}</span>` : ''}
                        </div>
                      </div>
                      <div class="bp-acc-actions" data-stop="1">
                        <button class="bp-icon-btn bp-act-reload-switch" data-uid="${escapeHtml(acc.uid)}" title="切到此号并保进度刷新当前页">🔄</button>
                        <button class="bp-icon-btn bp-act-edit" data-uid="${escapeHtml(acc.uid)}" title="设置备注名">✏️</button>
                        <button class="bp-icon-btn bp-act-del" data-uid="${escapeHtml(acc.uid)}" title="从列表中移除（不会注销服务端）">🗑️</button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `}
        </div>

        <div class="bp-btn-group" style="justify-content: space-between;">
          <button class="bp-btn bp-btn-sm" id="bp-acc-reload-sync" title="保进度刷新当前页以同步画质/三连状态">🔄 保进度刷新当前页</button>
          <button class="bp-btn bp-btn-sm" id="bp-acc-local-clear" title="仅删除浏览器 Cookie，不通知 B 站退出原账号">🧹 仅清本地Cookie登新号</button>
        </div>
      `;

      // 面板刷新时保留已经绘好的二维码及其状态。
      if (qrCanvas) body.querySelector('#bp-qr-canvas')?.replaceWith(qrCanvas);
      if (qrStatus) body.querySelector('#bp-qr-status')?.replaceWith(qrStatus);
      // 绑定事件
      body.querySelectorAll('.bp-seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          Store.saveSettings({ switchMode: btn.dataset.mode });
          this.renderAccountsTab(body);
        });
      });

      body.querySelector('#bp-acc-capture-btn')?.addEventListener('click', async () => {
        await AccountManager.captureCurrentAccount({ silent: false });
        this.refreshAll();
      });

      body.querySelector('#bp-acc-qr-btn')?.addEventListener('click', () => {
        this.qrViewOpen = true;
        this.manualImportOpen = false;
        this.renderAccountsTab(body);
        this.launchQrInPanel();
      });

      body.querySelector('#bp-qr-refresh')?.addEventListener('click', () => this.launchQrInPanel());
      body.querySelector('#bp-qr-close')?.addEventListener('click', () => {
        AccountManager.stopQrLogin();
        this.qrViewOpen = false;
        this.renderAccountsTab(body);
      });

      body.querySelector('#bp-acc-verify-all')?.addEventListener('click', () => AccountManager.verifyAllAccounts());

      body.querySelector('#bp-acc-import-toggle')?.addEventListener('click', () => {
        this.manualImportOpen = !this.manualImportOpen;
        this.renderAccountsTab(body);
      });
      body.querySelector('#bp-import-close')?.addEventListener('click', () => {
        this.manualImportOpen = false;
        this.renderAccountsTab(body);
      });

      body.querySelector('#bp-export-json')?.addEventListener('click', () => {
        const data = JSON.stringify(Store.getAccounts(), null, 2);
        if (typeof GM_setClipboard === 'function') {
          GM_setClipboard(data);
        } else {
          navigator.clipboard?.writeText(data);
        }
        this.toast('已复制多账号 JSON 备份到剪贴板（含登录凭证，请妥善保管！）', 'success');
      });

      body.querySelector('#bp-import-confirm')?.addEventListener('click', async () => {
        const text = body.querySelector('#bp-import-text')?.value?.trim() || '';
        const alias = body.querySelector('#bp-import-alias')?.value || '';
        if (!text) return this.toast('请先粘贴 Cookie 或 JSON 备份内容', 'warn');

        if (text.startsWith('[')) {
          try {
            const arr = JSON.parse(text);
            if (!Array.isArray(arr)) throw new Error('JSON 须为数组');
            let count = 0;
            for (const item of arr) {
              if (item && item.uid && item.cookies?.SESSDATA) {
                AccountManager.upsertAccount(item);
                count++;
              }
            }
            this.manualImportOpen = false;
            this.toast(`成功导入 ${count} 个账号！`, 'success');
            this.refreshAll();
          } catch (err) {
            this.toast(`JSON 解析失败：${err.message}`, 'error');
          }
          return;
        }

        const ok = await AccountManager.importManualCookie(text, alias);
        if (ok) {
          this.manualImportOpen = false;
          this.refreshAll();
        }
      });

      body.querySelector('#bp-acc-reload-sync')?.addEventListener('click', () => {
        PlayerEngine.saveResumeState();
        window.location.reload();
      });

      body.querySelector('#bp-acc-local-clear')?.addEventListener('click', () => {
        AccountManager.clearLocalSessionOnly();
      });

      // 账号列表点击秒切 / 操作按钮
      body.querySelectorAll('.bp-acc-item').forEach((item) => {
        item.addEventListener('click', (e) => {
          if (e.target.closest('[data-stop="1"]')) return;
          const uid = item.dataset.uid;
          if (uid) AccountManager.switchTo(uid);
        });
      });

      body.querySelectorAll('.bp-act-reload-switch').forEach((btn) => {
        btn.addEventListener('click', () => AccountManager.switchTo(btn.dataset.uid, 'reload'));
      });

      body.querySelectorAll('.bp-act-edit').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.editingAliasUid = this.editingAliasUid === btn.dataset.uid ? null : btn.dataset.uid;
          this.renderAccountsTab(body);
          body.querySelector('.bp-alias-input')?.focus();
        });
      });

      body.querySelectorAll('.bp-alias-save').forEach((btn) => {
        btn.addEventListener('click', () => {
          const input = body.querySelector(`.bp-alias-input[data-uid="${btn.dataset.uid}"]`);
          AccountManager.updateAlias(btn.dataset.uid, input?.value || '');
          this.editingAliasUid = null;
          this.toast('备注已更新', 'success');
          this.renderAccountsTab(body);
        });
      });

      body.querySelectorAll('.bp-act-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          AccountManager.deleteAccount(btn.dataset.uid);
          this.toast('已从列表移除（服务端登录态未受影响）', 'info');
          this.refreshAll();
        });
      });
    },

    launchQrInPanel() {
      const canvas = this.shadow.getElementById('bp-qr-canvas');
      const statusEl = this.shadow.getElementById('bp-qr-status');
      if (!canvas || !statusEl) return;

      AccountManager.startQrLogin({
        onQrReady: (qrUrl) => QRCodeEngine.renderToCanvas(canvas, qrUrl, 188),
        onStatus: (msg, type) => {
          const el = this.shadow.getElementById('bp-qr-status');
          if (!el) return;
          el.textContent = msg;
          el.className = `bp-qr-status ${type || ''}`;
        },
        onSuccess: (info) => {
          this.qrViewOpen = false;
          this.toast(`🎉 已无感添加新账号「${info.uname}」，随时一键秒切！`, 'success');
          this.refreshAll();
        },
        onError: (msg) => {
          const el = this.shadow.getElementById('bp-qr-status');
          if (el) {
            el.textContent = `❌ ${msg}`;
            el.className = 'bp-qr-status expired';
          }
        },
      });
    },

    // ---------- Tab 2: 自定义倍速引擎 ----------
    renderSpeedTab(body) {
      const settings = Store.getSettings();
      const cur = PlayerEngine.activeSpeed;

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-speed-hero">
            <div>
              <div class="bp-muted">当前视频播放倍速</div>
              <div class="bp-speed-readout" id="bp-speed-display">${SpeedUtils.format(cur)}</div>
            </div>
            <div class="bp-btn-group">
              <button class="bp-btn" id="bp-spd-minus">-${settings.speedStep}</button>
              <button class="bp-btn bp-btn-blue" id="bp-spd-reset">1.0x</button>
              <button class="bp-btn" id="bp-spd-plus">+${settings.speedStep}</button>
            </div>
          </div>

          <input class="bp-slider" type="range" id="bp-spd-slider" min="0.1" max="8" step="0.05" value="${Math.min(8, cur)}" />
          <div class="bp-row" style="margin-top:8px;">
            <span class="bp-muted">精准输入 (0.1x ~ 16x)：</span>
            <div style="display:flex; gap:5px;">
              <input class="bp-input" type="number" id="bp-spd-input" min="0.1" max="16" step="0.05" value="${cur}" style="width:74px;" />
              <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-spd-apply">应用</button>
            </div>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🎯 快捷倍速档位 (同步注入 B 站原生菜单)</span>
            <button class="bp-btn bp-btn-sm" id="bp-spd-reset-presets">恢复默认</button>
          </div>
          <div class="bp-chips" id="bp-spd-chips">
            ${settings.speedPresets
              .map(
                (p) => `
              <button class="bp-chip ${Math.abs(p - cur) < 0.01 ? 'active' : ''}" data-rate="${p}">
                <span>${SpeedUtils.format(p)}</span>
                ${p !== 1.0 ? `<span class="bp-chip-del" data-del="${p}" title="删除此档位">×</span>` : ''}
              </button>`
              )
              .join('')}
          </div>
          <div class="bp-row" style="margin-top:10px;">
            <input class="bp-input" type="number" id="bp-spd-add-val" min="0.1" max="16" step="0.05" placeholder="添加自定义倍速如 2.75" style="flex:1;" />
            <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-spd-add-btn">+ 添加档位</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>🧠 倍速记忆与冲刺设置</span></div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">倍速记忆方式</div>
              <div class="bp-toggle-desc">
                ${(() => {
                  const up = PlayerEngine.getUploaderInfo();
                  if (settings.speedRememberMode === 'per_uploader' && up.mid) {
                    const saved = Store.getUploaderSpeed(up.mid);
                    return `当前 UP：${escapeHtml(up.name || up.mid)}${saved ? `（已记 ${SpeedUtils.format(saved)}）` : '（未单独设置）'}`;
                  }
                  return '切换视频或刷新后的默认行为';
                })()}
              </div>
            </div>
            <select class="bp-select" id="bp-spd-remember">
              <option value="global" ${settings.speedRememberMode === 'global' ? 'selected' : ''}>全局记住</option>
              <option value="per_uploader" ${settings.speedRememberMode === 'per_uploader' ? 'selected' : ''}>按 UP 主记住</option>
              <option value="per_video" ${settings.speedRememberMode === 'per_video' ? 'selected' : ''}>按单视频记住</option>
              <option value="session" ${settings.speedRememberMode === 'session' ? 'selected' : ''}>仅本次会话</option>
            </select>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">快捷键增减步进</div>
              <div class="bp-toggle-desc"><span class="bp-kbd">X</span>/<span class="bp-kbd">C</span> 或 <span class="bp-kbd">[</span>/<span class="bp-kbd">]</span> 每次调幅</div>
            </div>
            <select class="bp-select" id="bp-spd-step">
              <option value="0.1" ${settings.speedStep == 0.1 ? 'selected' : ''}>0.10x</option>
              <option value="0.25" ${settings.speedStep == 0.25 ? 'selected' : ''}>0.25x</option>
              <option value="0.5" ${settings.speedStep == 0.5 ? 'selected' : ''}>0.50x</option>
            </select>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🚀 长按临时冲刺倍速</div>
              <div class="bp-toggle-desc">按住立刻加速，松手瞬间恢复原速</div>
            </div>
            <div style="display:flex; gap:5px; align-items:center;">
              <select class="bp-select" id="bp-sprint-key">
                <option value="Backquote" ${settings.sprintKey === 'Backquote' ? 'selected' : ''}>长按 \` 键</option>
                <option value="ArrowRight" ${settings.sprintKey === 'ArrowRight' ? 'selected' : ''}>长按 → 键</option>
              </select>
              <input class="bp-input" type="number" id="bp-sprint-speed" min="1.5" max="16" step="0.25" value="${settings.sprintSpeed}" style="width:58px;" />
            </div>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">快捷键开关 (<span class="bp-kbd">Z</span>/<span class="bp-kbd">X</span>/<span class="bp-kbd">C</span>)</div>
              <div class="bp-toggle-desc"><span class="bp-kbd">Z</span> 键在 1.0x 与上次倍速间一键来回切</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-spd-hotkeys" ${settings.enableSpeedHotkeys ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
        </div>
      `;

      const slider = body.querySelector('#bp-spd-slider');
      const input = body.querySelector('#bp-spd-input');
      const display = body.querySelector('#bp-speed-display');

      const updateLive = (v) => {
        PlayerEngine.setSpeed(v);
        if (display) display.textContent = SpeedUtils.format(PlayerEngine.activeSpeed);
        if (input) input.value = PlayerEngine.activeSpeed;
        if (slider) slider.value = Math.min(8, PlayerEngine.activeSpeed);
        body.querySelectorAll('.bp-chip').forEach((ch) => {
          ch.classList.toggle('active', Math.abs(parseFloat(ch.dataset.rate) - PlayerEngine.activeSpeed) < 0.01);
        });
      };

      body.querySelector('#bp-spd-minus')?.addEventListener('click', () => updateLive(PlayerEngine.activeSpeed - settings.speedStep));
      body.querySelector('#bp-spd-plus')?.addEventListener('click', () => updateLive(PlayerEngine.activeSpeed + settings.speedStep));
      body.querySelector('#bp-spd-reset')?.addEventListener('click', () => updateLive(1.0));
      slider?.addEventListener('input', () => updateLive(parseFloat(slider.value)));
      body.querySelector('#bp-spd-apply')?.addEventListener('click', () => updateLive(parseFloat(input.value)));

      body.querySelectorAll('.bp-chip').forEach((chip) => {
        chip.addEventListener('click', (e) => {
          const del = e.target.closest('.bp-chip-del');
          if (del) {
            e.stopPropagation();
            const delVal = parseFloat(del.dataset.del);
            const next = Store.getSettings().speedPresets.filter((x) => Math.abs(x - delVal) > 0.001);
            Store.saveSettings({ speedPresets: next });
            PlayerEngine.injectNativeRateMenu();
            this.renderSpeedTab(body);
            return;
          }
          updateLive(parseFloat(chip.dataset.rate));
        });
      });

      body.querySelector('#bp-spd-add-btn')?.addEventListener('click', () => {
        const valEl = body.querySelector('#bp-spd-add-val');
        const v = SpeedUtils.clamp(parseFloat(valEl.value));
        if (!valEl.value) return this.toast('请输入倍速数值', 'warn');
        const next = SpeedUtils.normalizePresets([...Store.getSettings().speedPresets, v]);
        Store.saveSettings({ speedPresets: next });
        PlayerEngine.injectNativeRateMenu();
        this.toast(`已添加 ${SpeedUtils.format(v)} 档位`, 'success');
        this.renderSpeedTab(body);
      });

      body.querySelector('#bp-spd-reset-presets')?.addEventListener('click', () => {
        Store.saveSettings({ speedPresets: DEFAULT_SETTINGS.speedPresets });
        PlayerEngine.injectNativeRateMenu();
        this.toast('已恢复默认倍速档位', 'info');
        this.renderSpeedTab(body);
      });

      body.querySelector('#bp-spd-remember')?.addEventListener('change', (e) => {
        Store.saveSettings({ speedRememberMode: e.target.value });
        this.toast('倍速记忆策略已保存', 'success');
      });
      body.querySelector('#bp-spd-step')?.addEventListener('change', (e) => {
        Store.saveSettings({ speedStep: parseFloat(e.target.value) });
        this.renderSpeedTab(body);
      });
      body.querySelector('#bp-sprint-key')?.addEventListener('change', (e) => {
        Store.saveSettings({ sprintKey: e.target.value });
        this.toast('冲刺触发键已更新', 'success');
      });
      body.querySelector('#bp-sprint-speed')?.addEventListener('change', (e) => {
        Store.saveSettings({ sprintSpeed: SpeedUtils.clamp(parseFloat(e.target.value)) });
        this.toast('冲刺倍速已保存', 'success');
      });
      body.querySelector('#bp-spd-hotkeys')?.addEventListener('change', (e) => {
        Store.saveSettings({ enableSpeedHotkeys: e.target.checked });
      });
    },

    // ---------- Tab 3: 音视频下载中心 ----------
    renderDownloadTab(body) {
      const currentKey = UrlCleaner.getVideoKey();
      const isVideoLike = PlayerEngine.isVideoPage();
      const dl = MediaDownloader;

      // 首次打开或切换到新视频时自动触发解析
      if (isVideoLike && !dl.resolving && dl.resolvedKey !== currentKey && !dl.resolveError) {
        dl.resolveCurrentVideo();
      }
      // 同步拉取多 P / 合集 / 番剧 / 播单批量队列目录
      const batchRoot = dl.getBatchRootKey();
      if (isVideoLike && batchRoot && !dl.batch.running && !dl.batch.loading && !dl.batch.loadError && dl.batch.catalogRootKey !== batchRoot) {
        dl.resolveBatchCatalog();
      }

      const data = dl.resolvedKey === currentKey ? dl.resolvedData : null;
      const task = dl.task;
      const b = dl.batch;
      const activeGroup = dl.getActiveBatchGroup();
      const selectedCount = activeGroup
        ? activeGroup.items.filter((it) => b.selectedIds.has(it.id)).length
        : 0;
      const retryableCount = activeGroup
        ? activeGroup.items.filter((it) => {
            const st = b.itemStates[it.id]?.status;
            return st === 'error' || st === 'cancelled';
          }).length
        : 0;

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title">
            <span>⬇️ B 站音视频无损下载</span>
            <button class="bp-btn bp-btn-sm" id="bp-dl-refresh">${dl.resolving ? '解析中...' : '🔄 重新解析'}</button>
          </div>

          ${!isVideoLike ? `
            <div style="text-align:center; padding: 16px 8px; color: var(--bp-muted); line-height: 1.6;">
              请先打开任意 <b>B 站视频页</b> 或 <b>番剧播放页</b>，<br/>即可一键解析并下载高清 MP4 视频与纯音频！
            </div>
          ` : dl.resolving ? `
            <div style="text-align:center; padding: 18px 8px; color: var(--bp-muted);">
              ⏳ 正在通过 WBI 安全接口解析当前视频最高画质与无损音轨...
            </div>
          ` : dl.resolveError ? `
            <div class="bp-alert">${escapeHtml(dl.resolveError)}</div>
            <button class="bp-btn bp-btn-primary" id="bp-dl-retry" style="width:100%;">重试解析</button>
          ` : data ? `
            <div style="margin-bottom:10px;">
              <div style="font-weight:700; font-size:12.5px; color:#fff; line-height:1.4; margin-bottom:4px;">
                ${escapeHtml(data.meta.title)}${data.meta.partTitle ? ` · ${escapeHtml(data.meta.partTitle)}` : ''}
              </div>
              <div class="bp-muted" style="display:flex; gap:8px; flex-wrap:wrap;">
                <span>${escapeHtml(data.meta.bvid || `ep${data.meta.epId}`)}</span>
                ${data.duration ? `<span>⏱️ ${formatTime(data.duration)}</span>` : ''}
                <span>🎞️ ${data.videos.length} 路视频</span>
                <span>🎵 ${data.audios.length} 路音频</span>
              </div>
            </div>

            ${data.videos.length > 0 ? `
              <div class="bp-dl-field">
                <label>视频画质 & 编码（默认优先 H.264 兼容性最佳）</label>
                <select class="bp-select" id="bp-dl-video-sel">
                  ${data.videos
                    .map(
                      (v, i) =>
                        `<option value="${i}" ${i === dl.selectedVideoIdx ? 'selected' : ''}>${escapeHtml(v.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>
            ` : ''}

            ${data.audios.length > 0 ? `
              <div class="bp-dl-field">
                <label>音频音质（支持 M4A / Hi-Res 无损 FLAC / 杜比）</label>
                <select class="bp-select" id="bp-dl-audio-sel">
                  ${data.audios
                    .map(
                      (a, i) =>
                        `<option value="${i}" ${i === dl.selectedAudioIdx ? 'selected' : ''}>${escapeHtml(a.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>
            ` : ''}

            <div class="bp-btn-group" style="flex-direction:column; gap:7px; margin-top:10px;">
              ${(() => {
                const estBytes = dl.getEstimatedMergedBytes(data);
                if (estBytes >= dl.LARGE_FILE_WARN_BYTES) {
                  return `<div class="bp-alert" id="bp-dl-size-warn" style="margin:0;">⚠️ 预估合并体积约 <b>${dl.formatBytes(estBytes)}</b>，超大文件在浏览器内合并可能占用较高内存，推荐改用下方「复制 FFmpeg 命令行」或分轨下载。</div>`;
                }
                return `<div id="bp-dl-size-warn" style="display:none;"></div>`;
              })()}
              ${data.videos.length > 0 && data.audios.length > 0 ? `
                <button class="bp-btn bp-btn-primary" id="bp-dl-merged" ${task.active ? 'disabled' : ''}>
                  🎬 一键下载音画合一 MP4（本地无损合并${dl.getEstimatedMergedBytes(data) > 0 ? ` · 约 ${dl.formatBytes(dl.getEstimatedMergedBytes(data))}` : ''}）
                </button>
              ` : ''}
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px;">
                ${data.audios.length > 0 ? `
                  <button class="bp-btn bp-btn-blue" id="bp-dl-audio" ${task.active ? 'disabled' : ''}>
                    🎵 仅下纯音频
                  </button>
                ` : ''}
                ${data.videos.length > 0 ? `
                  <button class="bp-btn" id="bp-dl-video" ${task.active ? 'disabled' : ''}>
                    🎞️ 仅下纯视频
                  </button>
                ` : ''}
              </div>
              ${data.directMp4 ? `
                <button class="bp-btn" id="bp-dl-direct" ${task.active ? 'disabled' : ''}>
                  ⚡ ${escapeHtml(data.directMp4.label)}${data.directMp4.size ? ` (${dl.formatBytes(data.directMp4.size)})` : ''}
                </button>
              ` : ''}
              ${data.videos.length > 0 && data.audios.length > 0 ? `
                <button class="bp-btn bp-btn-sm" id="bp-dl-ffmpeg" title="超大 4K/8K 长视频推荐复制命令用本地 FFmpeg 下载">
                  📋 复制 FFmpeg 命令行（超大 4K/8K 推荐）
                </button>
              ` : ''}
            </div>
          ` : `
            <div style="text-align:center; padding: 14px 8px;">
              <button class="bp-btn bp-btn-primary" id="bp-dl-start-parse">🔍 解析当前视频音视频流</button>
            </div>
          `}
        </div>

        <div class="bp-card" id="bp-dl-progress-card" style="display:${task.active ? 'block' : 'none'};">
          <div class="bp-row">
            <span style="font-weight:700; font-size:12px;" id="bp-dl-stage">${escapeHtml(task.stage)}</span>
            <span style="color:var(--bp-pink); font-weight:700; font-variant-numeric:tabular-nums;" id="bp-dl-pct">${task.percent}%</span>
          </div>
          <div class="bp-progress-track">
            <div class="bp-progress-fill" id="bp-dl-bar" style="width:${task.percent}%;"></div>
          </div>
          <div class="bp-row">
            <span class="bp-muted" id="bp-dl-detail">${escapeHtml(task.detail)}</span>
            <button class="bp-btn bp-btn-danger bp-btn-sm" id="bp-dl-abort">✕ 取消</button>
          </div>
        </div>

        ${isVideoLike && (b.loading || b.groups.length > 0 || b.loadError) ? `
          <div class="bp-card" id="bp-batch-card">
            <div class="bp-card-title">
              <span>📚 多 P / 合集批量下载队列</span>
              <button class="bp-btn bp-btn-sm" id="bp-batch-refresh" ${b.running ? 'disabled' : ''}>${b.loading ? '读取中...' : '🔄 刷新'}</button>
            </div>
            ${b.loading ? `
              <div class="bp-muted" style="text-align:center;padding:10px 0;">⏳ 正在读取分 P / 合集 / 选集目录...</div>
            ` : b.loadError ? `
              <div class="bp-alert" style="margin:0;">${escapeHtml(b.loadError)}</div>
            ` : activeGroup ? `
              ${b.groups.length > 1 ? `
                <div class="bp-batch-groups">
                  ${b.groups.map((g) => `
                    <button class="bp-btn bp-btn-sm ${g.key === activeGroup.key ? 'bp-btn-primary' : ''}" data-batch-group="${escapeHtml(g.key)}" ${b.running ? 'disabled' : ''}>${escapeHtml(g.label)}</button>
                  `).join('')}
                </div>
              ` : ''}
              <div class="bp-batch-toolbar">
                <div class="bp-btn-group" style="gap:4px;">
                  <button class="bp-btn bp-btn-sm" id="bp-batch-all" ${b.running ? 'disabled' : ''}>全选</button>
                  <button class="bp-btn bp-btn-sm" id="bp-batch-inv" ${b.running ? 'disabled' : ''}>反选</button>
                  <button class="bp-btn bp-btn-sm" id="bp-batch-after" ${b.running ? 'disabled' : ''}>从当前往后</button>
                  <button class="bp-btn bp-btn-sm" id="bp-batch-none" ${b.running ? 'disabled' : ''}>清空</button>
                </div>
                <span class="bp-muted" id="bp-batch-count">已选 ${selectedCount} / ${activeGroup.items.length} 集</span>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">
                <select class="bp-select" id="bp-batch-mode" ${b.running ? 'disabled' : ''}>
                  <option value="merged" ${b.mode === 'merged' ? 'selected' : ''}>🎬 音画合一 MP4</option>
                  <option value="audio" ${b.mode === 'audio' ? 'selected' : ''}>🎵 仅纯音频</option>
                  <option value="video" ${b.mode === 'video' ? 'selected' : ''}>🎞️ 仅纯视频</option>
                </select>
                ${b.mode === 'audio' ? `
                  <select class="bp-select" id="bp-batch-spec" ${b.running ? 'disabled' : ''}>
                    <option value="192k" ${b.audioPref === '192k' ? 'selected' : ''}>192K M4A (推荐)</option>
                    <option value="best" ${b.audioPref === 'best' ? 'selected' : ''}>最高音质 (含 FLAC)</option>
                    <option value="132k" ${b.audioPref === '132k' ? 'selected' : ''}>132K M4A (省空间)</option>
                  </select>
                ` : `
                  <select class="bp-select" id="bp-batch-spec" ${b.running ? 'disabled' : ''}>
                    <option value="best" ${b.targetQn === 'best' ? 'selected' : ''}>最高可用画质</option>
                    <option value="120" ${b.targetQn === '120' ? 'selected' : ''}>4K 超清 (上限)</option>
                    <option value="116" ${b.targetQn === '116' ? 'selected' : ''}>1080P 60帧</option>
                    <option value="112" ${b.targetQn === '112' ? 'selected' : ''}>1080P+ 高码率</option>
                    <option value="80" ${b.targetQn === '80' ? 'selected' : ''}>1080P 高清</option>
                    <option value="64" ${b.targetQn === '64' ? 'selected' : ''}>720P 高清</option>
                    <option value="32" ${b.targetQn === '32' ? 'selected' : ''}>480P 清晰</option>
                  </select>
                `}
              </div>
              <div class="bp-batch-list">
                ${activeGroup.items.map((it) => {
                  const st = b.itemStates[it.id];
                  const stCls = st?.status === 'done' ? 'is-done' : (st?.status === 'error' || st?.status === 'cancelled') ? 'is-err' : st?.status === 'running' ? 'is-run' : '';
                  const checked = b.selectedIds.has(it.id);
                  return `
                    <label class="bp-batch-item ${it.isCurrent ? 'is-current' : ''}">
                      <input type="checkbox" class="bp-batch-chk" data-item-id="${escapeHtml(it.id)}" ${checked ? 'checked' : ''} ${b.running ? 'disabled' : ''} />
                      <span class="bp-batch-badge">${escapeHtml(it.badge)}</span>
                      <span class="bp-batch-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</span>
                      ${it.vipBadge ? `<span class="bp-batch-vip">${escapeHtml(it.vipBadge)}</span>` : ''}
                      ${it.duration ? `<span class="bp-batch-dur">${formatTime(it.duration)}</span>` : ''}
                      <span class="bp-batch-status ${stCls}" data-batch-status="${escapeHtml(it.id)}" title="${escapeHtml(st?.error || '')}">${escapeHtml(st?.text || '')}</span>
                    </label>
                  `;
                }).join('')}
              </div>
              <div class="bp-btn-group" style="flex-direction:column; gap:6px;">
                <button class="bp-btn bp-btn-primary" id="bp-batch-start" ${(selectedCount === 0 || task.active) ? 'disabled' : ''}>
                  🚀 开始批量下载 (${selectedCount} 集)
                </button>
                ${!task.active && retryableCount > 0 ? `
                  <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-batch-retry">
                    🔄 重试失败/取消项 (${retryableCount} 集)
                  </button>
                ` : ''}
              </div>
            ` : ''}
          </div>
        ` : ''}

        <div class="bp-card">
          <div class="bp-card-title"><span>🧰 快捷提取</span></div>
          <div class="bp-btn-group">
            <button class="bp-btn bp-btn-sm" id="bp-dl-cover">🖼️ 提取高清封面</button>
            <button class="bp-btn bp-btn-sm" id="bp-dl-clean-url">🔗 复制纯净链接</button>
            <button class="bp-btn bp-btn-sm" id="bp-dl-time-url">⏱️ 带进度链接</button>
          </div>
          <div class="bp-muted" style="margin-top:7px; line-height:1.45;">
            提示：高画质 (1080P+/60帧/4K) 与 Hi-Res 无损音质取决于当前账号权限，可先在「👥 多号」切到大会员号再点「🔄 重新解析」。
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>⚙️ 大文件下载引擎</span></div>
          ${(() => {
            const st = Store.getSettings();
            const canStream = typeof window.showSaveFilePicker === 'function';
            return `
              <div class="bp-toggle-row" style="padding:3px 0;">
                <div>
                  <div class="bp-toggle-label">分块断点续传 (≥24MB)</div>
                  <div class="bp-toggle-desc">按 8MB 分块拉取，单块失败自动重试不重头下载</div>
                </div>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-dl-opt-chunk" ${st.chunkedDownload !== false ? 'checked' : ''} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
              <div class="bp-toggle-row" style="padding:3px 0;">
                <div>
                  <div class="bp-toggle-label">Worker 后台线程合并</div>
                  <div class="bp-toggle-desc">独立线程执行 fMP4 封装，界面不卡顿（失败自动回退）</div>
                </div>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-dl-opt-worker" ${st.useWorkerMux !== false ? 'checked' : ''} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
              <div class="bp-toggle-row" style="padding:3px 0;">
                <div>
                  <div class="bp-toggle-label">流式直写磁盘 (实验性)</div>
                  <div class="bp-toggle-desc">${canStream ? '使用 File System Access API 边合并边写盘' : '当前浏览器不支持 showSaveFilePicker，自动回退 Blob'}</div>
                </div>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-dl-opt-stream" ${st.preferStreamSave ? 'checked' : ''} ${canStream ? '' : 'disabled'} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
            `;
          })()}
        </div>
      `;

      body.querySelector('#bp-dl-opt-chunk')?.addEventListener('change', (e) => {
        Store.saveSettings({ chunkedDownload: e.target.checked });
      });
      body.querySelector('#bp-dl-opt-worker')?.addEventListener('change', (e) => {
        Store.saveSettings({ useWorkerMux: e.target.checked });
      });
      body.querySelector('#bp-dl-opt-stream')?.addEventListener('change', (e) => {
        Store.saveSettings({ preferStreamSave: e.target.checked });
      });

      body.querySelector('#bp-dl-refresh')?.addEventListener('click', () => {
        dl.resolveError = '';
        dl.resolveCurrentVideo({ force: true });
      });
      body.querySelector('#bp-dl-retry')?.addEventListener('click', () => {
        dl.resolveError = '';
        dl.resolveCurrentVideo({ force: true });
      });
      body.querySelector('#bp-dl-start-parse')?.addEventListener('click', () => {
        dl.resolveCurrentVideo({ force: true });
      });

      const refreshMergedEstimate = () => {
        const estBytes = dl.getEstimatedMergedBytes(data);
        const mergeBtn = body.querySelector('#bp-dl-merged');
        if (mergeBtn) {
          mergeBtn.textContent = `🎬 一键下载音画合一 MP4（本地无损合并${estBytes > 0 ? ` · 约 ${dl.formatBytes(estBytes)}` : ''}）`;
        }
        const warnEl = body.querySelector('#bp-dl-size-warn');
        if (warnEl) {
          if (estBytes >= dl.LARGE_FILE_WARN_BYTES) {
            warnEl.style.display = '';
            warnEl.className = 'bp-alert';
            warnEl.style.margin = '0';
            warnEl.innerHTML = `⚠️ 预估合并体积约 <b>${dl.formatBytes(estBytes)}</b>，超大文件在浏览器内合并可能占用较高内存，推荐改用下方「复制 FFmpeg 命令行」或分轨下载。`;
          } else {
            warnEl.style.display = 'none';
          }
        }
      };

      body.querySelector('#bp-dl-video-sel')?.addEventListener('change', (e) => {
        dl.selectedVideoIdx = Number(e.target.value) || 0;
        refreshMergedEstimate();
      });
      body.querySelector('#bp-dl-audio-sel')?.addEventListener('change', (e) => {
        dl.selectedAudioIdx = Number(e.target.value) || 0;
        refreshMergedEstimate();
      });

      body.querySelector('#bp-dl-merged')?.addEventListener('click', () => dl.downloadMergedMp4());
      body.querySelector('#bp-dl-audio')?.addEventListener('click', () => dl.downloadAudioOnly());
      body.querySelector('#bp-dl-video')?.addEventListener('click', () => dl.downloadVideoOnly());
      body.querySelector('#bp-dl-direct')?.addEventListener('click', () => dl.downloadDirectMp4());
      body.querySelector('#bp-dl-ffmpeg')?.addEventListener('click', () => dl.copyFfmpegCommand());
      body.querySelector('#bp-dl-abort')?.addEventListener('click', () => dl.abortCurrent());

      body.querySelector('#bp-dl-cover')?.addEventListener('click', () => {
        const cover = PlayerEngine.getCoverUrl();
        if (!cover) return this.toast('当前页面未检测到高清封面地址', 'warn');
        window.open(cover, '_blank', 'noopener');
      });
      const copyLink = (withTime) => {
        const media = PlayerEngine.getMediaElement();
        const sec = withTime && media ? media.currentTime : null;
        const clean = UrlCleaner.clean(window.location.href, sec);
        if (typeof GM_setClipboard === 'function') GM_setClipboard(clean);
        else navigator.clipboard?.writeText(clean);
        this.toast(withTime ? `已复制带进度纯净链接 (${formatTime(sec || 0)})` : '已复制纯净无追踪链接', 'success');
      };
      body.querySelector('#bp-dl-clean-url')?.addEventListener('click', () => copyLink(false));
      body.querySelector('#bp-dl-time-url')?.addEventListener('click', () => copyLink(true));

      // 批量下载队列事件绑定
      const refreshBatchCount = () => {
        if (!activeGroup) return;
        const cnt = activeGroup.items.filter((it) => b.selectedIds.has(it.id)).length;
        const cntEl = body.querySelector('#bp-batch-count');
        if (cntEl) cntEl.textContent = `已选 ${cnt} / ${activeGroup.items.length} 集`;
        const startBtn = body.querySelector('#bp-batch-start');
        if (startBtn) {
          startBtn.textContent = `🚀 开始批量下载 (${cnt} 集)`;
          startBtn.disabled = cnt === 0 || dl.task.active;
        }
      };

      body.querySelector('#bp-batch-refresh')?.addEventListener('click', () => {
        dl.batch.loadError = '';
        dl.resolveBatchCatalog({ force: true });
      });
      body.querySelectorAll('[data-batch-group]').forEach((btn) => {
        btn.addEventListener('click', () => {
          b.activeGroupKey = btn.dataset.batchGroup;
          b.selectedIds = new Set();
          b.itemStates = {};
          const nextGroup = dl.getActiveBatchGroup();
          const cur = nextGroup?.items.find((it) => it.isCurrent) || nextGroup?.items[0];
          if (cur) b.selectedIds.add(cur.id);
          this.renderDownloadTab(body);
        });
      });
      body.querySelector('#bp-batch-all')?.addEventListener('click', () => {
        if (!activeGroup) return;
        activeGroup.items.forEach((it) => b.selectedIds.add(it.id));
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => { chk.checked = true; });
        refreshBatchCount();
      });
      body.querySelector('#bp-batch-none')?.addEventListener('click', () => {
        b.selectedIds.clear();
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => { chk.checked = false; });
        refreshBatchCount();
      });
      body.querySelector('#bp-batch-inv')?.addEventListener('click', () => {
        if (!activeGroup) return;
        activeGroup.items.forEach((it) => {
          if (b.selectedIds.has(it.id)) b.selectedIds.delete(it.id);
          else b.selectedIds.add(it.id);
        });
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => {
          chk.checked = b.selectedIds.has(chk.dataset.itemId);
        });
        refreshBatchCount();
      });
      body.querySelector('#bp-batch-after')?.addEventListener('click', () => {
        if (!activeGroup) return;
        const startIdx = Math.max(0, activeGroup.items.findIndex((it) => it.isCurrent));
        b.selectedIds.clear();
        activeGroup.items.slice(startIdx).forEach((it) => b.selectedIds.add(it.id));
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => {
          chk.checked = b.selectedIds.has(chk.dataset.itemId);
        });
        refreshBatchCount();
      });
      body.querySelectorAll('.bp-batch-chk').forEach((chk) => {
        chk.addEventListener('change', (e) => {
          const id = e.target.dataset.itemId;
          if (e.target.checked) b.selectedIds.add(id);
          else b.selectedIds.delete(id);
          refreshBatchCount();
        });
      });
      body.querySelector('#bp-batch-mode')?.addEventListener('change', (e) => {
        b.mode = e.target.value;
        this.renderDownloadTab(body);
      });
      body.querySelector('#bp-batch-spec')?.addEventListener('change', (e) => {
        if (b.mode === 'audio') b.audioPref = e.target.value;
        else b.targetQn = e.target.value;
      });
      body.querySelector('#bp-batch-start')?.addEventListener('click', () => dl.startBatchDownload({ retryFailedOnly: false }));
      body.querySelector('#bp-batch-retry')?.addEventListener('click', () => dl.startBatchDownload({ retryFailedOnly: true }));
    },

    updateDownloadProgressDom() {
      if (!this.drawerOpen || this.activeTab !== 'download' || !this.shadow) return;
      const card = this.shadow.getElementById('bp-dl-progress-card');
      if (card) {
        const task = MediaDownloader.task;
        card.style.display = task.active ? 'block' : 'none';
        const stageEl = this.shadow.getElementById('bp-dl-stage');
        const pctEl = this.shadow.getElementById('bp-dl-pct');
        const barEl = this.shadow.getElementById('bp-dl-bar');
        const detailEl = this.shadow.getElementById('bp-dl-detail');
        if (stageEl) stageEl.textContent = task.stage;
        if (pctEl) pctEl.textContent = `${task.percent}%`;
        if (barEl) barEl.style.width = `${task.percent}%`;
        if (detailEl) detailEl.textContent = task.detail;
      }
      // 同步原地刷新批量队列各分集状态角标，不破坏滚动位置
      const states = MediaDownloader.batch.itemStates;
      this.shadow.querySelectorAll('[data-batch-status]').forEach((el) => {
        const st = states[el.dataset.batchStatus];
        const nextText = st?.text || '';
        if (el.textContent !== nextText) el.textContent = nextText;
        el.className = `bp-batch-status${st?.status === 'done' ? ' is-done' : (st?.status === 'error' || st?.status === 'cancelled') ? ' is-err' : st?.status === 'running' ? ' is-run' : ''}`;
        if (st?.error) el.title = st.error;
      });
    },

    // ---------- Tab 4: 圆角毛玻璃美化包 ----------
    renderBeautyTab(body) {
      const s = Store.getSettings();
      const presets = Object.values(GLASS_PRESETS);

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-toggle-row" style="padding:2px 0;">
            <div>
              <div class="bp-toggle-label" style="font-weight:700;">✨ 启用全站圆角毛玻璃美化包</div>
              <div class="bp-toggle-desc">重塑首页、播放页、评论区、顶栏与弹窗，全屏自动零圆角</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-glass-enabled" ${s.glassEnabled ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
        </div>

        <div class="bp-card" style="${s.glassEnabled ? '' : 'opacity:0.5; pointer-events:none;'}">
          <div class="bp-card-title">
            <span>🎨 主题氛围预设</span>
            <button class="bp-btn bp-btn-sm" id="bp-glass-reset">恢复默认</button>
          </div>
          <div class="bp-preset-grid">
            ${presets
              .map(
                (p) => `
              <button style="${s.glassPreset === p.id ? `border-color:${p.accent};background:${p.accentSoft}` : ''}" class="bp-preset-card ${s.glassPreset === p.id ? 'active' : ''}" data-preset="${p.id}">
                <div class="bp-preset-swatch" style="background:${p.swatch};"></div>
                <div style="min-width:0;">
                  <div class="bp-preset-name">${p.name}</div>
                  <div class="bp-preset-desc">${p.desc}</div>
                </div>
              </button>`
              )
              .join('')}
          </div>

          ${s.glassPreset === 'custom' ? `
            <div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--bp-border);">
              <div class="bp-row" style="margin-bottom:6px;">
                <input class="bp-input" id="bp-wall-url" placeholder="粘贴壁纸图片链接 (https://...)" value="${escapeHtml(s.glassWallpaperUrl?.startsWith('data:') ? '' : (s.glassWallpaperUrl || ''))}" style="flex:1;" />
                <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-wall-apply">应用</button>
              </div>
              <div class="bp-btn-group" style="margin-bottom:8px;">
                <label class="bp-btn bp-btn-sm" style="cursor:pointer;">
                  📁 上传本地壁纸
                  <input type="file" id="bp-wall-file" accept="image/*" style="display:none;" />
                </label>
                ${s.glassWallpaperUrl ? `<button class="bp-btn bp-btn-danger bp-btn-sm" id="bp-wall-clear">清除壁纸</button>` : ''}
              </div>
              <div class="bp-toggle-row" style="padding:4px 0 8px;">
                <span class="bp-toggle-label">壁纸上使用深色玻璃卡片</span>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-wall-dark" ${s.glassDarkTone ? 'checked' : ''} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
              <div class="bp-filter-row" style="margin-bottom:0;">
                <span>壁纸暗度</span>
                <input class="bp-slider" type="range" id="bp-wall-dim" min="0" max="75" value="${s.glassWallpaperDim}" />
                <span class="bp-muted" id="bp-wall-dim-v">${s.glassWallpaperDim}%</span>
              </div>
            </div>
          ` : ''}
        </div>

        <div class="bp-card" style="${s.glassEnabled ? '' : 'opacity:0.5; pointer-events:none;'}">
          <div class="bp-card-title"><span>💎 质感实时精调（滑动即刻预览）</span></div>
          <div class="bp-filter-row">
            <span>全局圆角</span>
            <input class="bp-slider" type="range" id="bp-g-radius" min="8" max="24" value="${Math.min(24, s.glassRadius)}" />
            <span class="bp-muted" id="bp-g-radius-v">${Math.min(24, s.glassRadius)}px</span>
          </div>
          <div class="bp-filter-row">
            <span>毛玻璃模糊</span>
            <input class="bp-slider" type="range" id="bp-g-blur" min="4" max="32" value="${s.glassBlur}" />
            <span class="bp-muted" id="bp-g-blur-v">${s.glassBlur}px</span>
          </div>
          <div class="bp-filter-row" style="margin-bottom:8px;">
            <span>卡片透明度</span>
            <input class="bp-slider" type="range" id="bp-g-op" min="35" max="92" value="${s.glassOpacity}" />
            <span class="bp-muted" id="bp-g-op-v">${s.glassOpacity}%</span>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">✨ 视频卡片悬停微浮高光</div>
              <div class="bp-toggle-desc">鼠标移上封面时轻盈上浮并散发主题柔光</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-hover" ${s.glassHoverLift ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🌈 播放器柔光玻璃外框</div>
              <div class="bp-toggle-desc">非全屏状态下为播放器增加圆角发光边框</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-glow" ${s.glassPlayerGlow ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🌙 定时切换极夜液态</div>
              <div class="bp-toggle-desc">按本地时间切换，结束后恢复上方所选主题。建议先选浅色主题。</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-autonight" ${s.glassAutoNight ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
          <div class="bp-row" style="gap:8px;margin:8px 0;">
            <label for="bp-night-start">开始</label>
            <input type="time" class="bp-input" style="width:112px;color-scheme:dark" id="bp-night-start" value="${s.glassNightStart}" required />
            <label for="bp-night-end">结束</label>
            <input type="time" class="bp-input" style="width:112px;color-scheme:dark" id="bp-night-end" value="${s.glassNightEnd}" required />
          </div>
          <div class="bp-muted" id="bp-night-note" aria-live="polite"></div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">⚡ 渲染性能档位</div>
              <div class="bp-toggle-desc">老电脑或核显建议切「极简」或「均衡」</div>
            </div>
            <div class="bp-segment" style="grid-template-columns:repeat(3,1fr); width:168px;">
              <button class="bp-seg-btn ${s.glassPerfTier === 'minimal' ? 'active' : ''}" data-perf="minimal">极简</button>
              <button class="bp-seg-btn ${s.glassPerfTier === 'balanced' ? 'active' : ''}" data-perf="balanced">均衡</button>
              <button class="bp-seg-btn ${s.glassPerfTier === 'rich' ? 'active' : ''}" data-perf="rich">精致</button>
            </div>
          </div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🚫 仅在当前站点禁用美化</div>
              <div class="bp-toggle-desc">当前域名：${escapeHtml(location.hostname)}</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-disable-host" ${ThemePack.isDisabledOnHost(s, location.hostname) ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
        </div>
      `;

      body.querySelector('#bp-glass-enabled')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassEnabled: e.target.checked });
        ThemePack.apply();
        this.renderBeautyTab(body);
        this.toast(e.target.checked ? '✨ 已开启圆角毛玻璃美化包' : '已关闭美化包，恢复 B 站原生样式', 'info');
      });

      body.querySelectorAll('.bp-preset-card').forEach((card) => {
        card.addEventListener('click', () => {
          const preset = card.dataset.preset;
          Store.saveSettings({ glassPreset: preset });
          ThemePack.apply();
          this.renderBeautyTab(body);
        });
      });

      body.querySelector('#bp-glass-reset')?.addEventListener('click', () => {
        Store.saveSettings({
          glassEnabled: true,
          glassPreset: DEFAULT_SETTINGS.glassPreset,
          glassAutoNight: DEFAULT_SETTINGS.glassAutoNight,
          glassNightStart: DEFAULT_SETTINGS.glassNightStart,
          glassNightEnd: DEFAULT_SETTINGS.glassNightEnd,
          glassDarkTone: false,
          glassRadius: 14,
          glassBlur: 20,
          glassOpacity: 76,
          glassHoverLift: true,
          glassPlayerGlow: false,
          glassWallpaperDim: 22,
        });
        ThemePack.apply();
        this.renderBeautyTab(body);
        this.toast('已恢复默认毛玻璃参数', 'info');
      });

      const bindLiveRange = (id, key, unit) => {
        const el = body.querySelector(`#${id}`);
        const valEl = body.querySelector(`#${id}-v`);
        el?.addEventListener('input', () => {
          const v = Number(el.value);
          if (valEl) valEl.textContent = `${v}${unit}`;
          Store.saveSettings({ [key]: v });
          ThemePack.apply();
        });
      };
      bindLiveRange('bp-g-radius', 'glassRadius', 'px');
      bindLiveRange('bp-g-blur', 'glassBlur', 'px');
      bindLiveRange('bp-g-op', 'glassOpacity', '%');
      bindLiveRange('bp-wall-dim', 'glassWallpaperDim', '%');

      body.querySelector('#bp-g-hover')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassHoverLift: e.target.checked });
        ThemePack.apply();
      });
      body.querySelector('#bp-g-glow')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassPlayerGlow: e.target.checked });
        ThemePack.apply();
      });
      const start = body.querySelector('#bp-night-start');
      const end = body.querySelector('#bp-night-end');
      const updateNote = () => {
        body.querySelector('#bp-night-note').textContent = start.value === end.value
          ? '起止时间相同，暂停自动切换。'
          : start.value > end.value ? '次日结束' : '当天结束';
      };
      updateNote();
      for (const field of [start, end]) {
        field.addEventListener('change', () => {
          if (!field.validity.valid || !field.value) {
            const saved = Store.getSettings();
            field.value = field === start ? saved.glassNightStart : saved.glassNightEnd;
          }
          updateNote();
          Store.saveSettings({ glassNightStart: start.value, glassNightEnd: end.value });
          ThemePack.apply();
        });
      }
      body.querySelector('#bp-g-autonight')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassAutoNight: e.target.checked });
        ThemePack.apply();
        this.toast(e.target.checked ? '🌙 已开启夜间自动极夜模式' : '已关闭夜间自动切换', 'info');
      });
      body.querySelectorAll('[data-perf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          Store.saveSettings({ glassPerfTier: btn.dataset.perf });
          ThemePack.apply();
          this.renderBeautyTab(body);
        });
      });
      body.querySelector('#bp-g-disable-host')?.addEventListener('change', (e) => {
        const curHost = location.hostname;
        const list = new Set(Store.getSettings().glassDisabledHosts || []);
        if (e.target.checked) list.add(curHost);
        else list.delete(curHost);
        Store.saveSettings({ glassDisabledHosts: Array.from(list) });
        ThemePack.apply();
        this.toast(e.target.checked ? `已在 ${curHost} 禁用美化` : `已在 ${curHost} 恢复美化`, 'info');
      });
      body.querySelector('#bp-wall-dark')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassDarkTone: e.target.checked });
        ThemePack.apply();
      });

      body.querySelector('#bp-wall-apply')?.addEventListener('click', () => {
        const raw = body.querySelector('#bp-wall-url')?.value?.trim() || '';
        const safe = sanitizeCssUrl(raw);
        if (!safe) return this.toast('请输入有效的 http(s) 图片链接', 'warn');
        Store.saveSettings({ glassWallpaperUrl: safe, glassPreset: 'custom' });
        ThemePack.apply();
        this.renderBeautyTab(body);
        this.toast('🖼️ 自定义壁纸已生效！', 'success');
      });

      body.querySelector('#bp-wall-clear')?.addEventListener('click', () => {
        Store.saveSettings({ glassWallpaperUrl: '' });
        ThemePack.apply();
        this.renderBeautyTab(body);
      });

      body.querySelector('#bp-wall-file')?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxW = 1920;
            let w = img.width;
            let h = img.height;
            if (w > maxW) {
              h = Math.round((h * maxW) / w);
              w = maxW;
            }
            const cv = document.createElement('canvas');
            cv.width = w;
            cv.height = h;
            cv.getContext('2d').drawImage(img, 0, 0, w, h);
            const dataUrl = cv.toDataURL('image/jpeg', 0.84);
            Store.saveSettings({ glassWallpaperUrl: dataUrl, glassPreset: 'custom' });
            ThemePack.apply();
            this.renderBeautyTab(body);
            this.toast('🖼️ 本地壁纸已保存并启用！', 'success');
          };
          img.onerror = () => this.toast('图片读取失败', 'error');
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    },

    // ---------- Tab 5: 更多 (放映室工具 + 增强净化设置) ----------
    renderMoreTab(body) {
      body.innerHTML = `
        <div class="bp-segment" style="margin-bottom:10px;">
          <button class="bp-seg-btn ${this.moreSubTab === 'lab' ? 'active' : ''}" data-sub="lab">🎬 放映室工具</button>
          <button class="bp-seg-btn ${this.moreSubTab === 'settings' ? 'active' : ''}" data-sub="settings">⚙️ 增强与净化</button>
        </div>
        <button class="bp-btn" style="width:100%;margin-bottom:10px" data-sub="discover">🧭 破茧探索 · 本机统计</button>
        <div id="bp-more-slot"></div>
      `;
      body.querySelectorAll('[data-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.moreSubTab = btn.dataset.sub;
          this.renderMoreTab(body);
        });
      });
      const slot = body.querySelector('#bp-more-slot');
      if (this.moreSubTab === 'lab') this.renderLabTab(slot);
      else if (this.moreSubTab === 'discover') this.renderDiscovery(slot);
      else this.renderSettingsTab(slot);
    },

    renderDiscovery(slot) {
      if (!Discovery.batch.length) Discovery.refresh();
      const prefs = Discovery.getPrefs();
      const liked = new Set(prefs.likedCategories);
      const disliked = new Set(prefs.dislikedCategories);
      slot.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title"><span>🧭 换个领域看看</span> <button class="bp-btn bp-btn-sm" id="bp-shuffle">换一批</button></div>
          <p class="bp-muted" style="margin:0 0 8px;">从本地题库随机抽取（自动避开近期重复），点击到 B 站搜索。</p>
          ${Discovery.batch.map(({ category, topic }) => `
            <div style="display:flex;align-items:center;gap:5px;margin:7px 0;">
              <a class="bp-btn bp-disc-link" style="flex:1;justify-content:space-between;text-decoration:none"
                 href="https://search.bilibili.com/all?keyword=${encodeURIComponent(topic)}" target="_blank" rel="noopener noreferrer">
                <span>${escapeHtml(category)} · ${escapeHtml(topic)}</span> ↗
              </a>
              <button class="bp-icon-btn bp-disc-like" data-cat="${escapeHtml(category)}" title="喜欢此领域（提高推荐权重）" style="width:26px;height:26px;font-size:12px;${liked.has(category) ? 'color:#86efac;background:rgba(34,197,94,0.18);' : ''}">👍</button>
              <button class="bp-icon-btn bp-disc-dislike" data-cat="${escapeHtml(category)}" title="不感兴趣（减少出现）" style="width:26px;height:26px;font-size:12px;${disliked.has(category) ? 'color:#fca5a5;background:rgba(239,68,68,0.18);' : ''}">👎</button>
            </div>`).join('')}
        </div>
        <div class="bp-card">
          <div class="bp-card-title"><span>✨ 自定义兴趣题库 (${prefs.customTopics.length})</span></div>
          <div class="bp-row" style="gap:5px;">
            <input class="bp-input" id="bp-disc-cat" placeholder="分类如: 摄影" style="width:88px;" />
            <input class="bp-input" id="bp-disc-topic" placeholder="话题如: 胶片冲洗" style="flex:1;" />
            <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-disc-add">+ 添加</button>
          </div>
          ${prefs.customTopics.length > 0 ? `
            <div class="bp-chips" style="margin-top:8px;">
              ${prefs.customTopics.map((it) => `
                <span class="bp-chip" style="padding:3px 8px;font-size:11px;">
                  <span>${escapeHtml(it.category)}·${escapeHtml(it.topic)}</span>
                  <span class="bp-chip-del bp-disc-del" data-topic="${escapeHtml(it.topic)}">×</span>
                </span>`).join('')}
            </div>` : ''}
        </div>
        <div class="bp-card">
          <div class="bp-card-title"><span>📊 本机统计</span> <button class="bp-btn bp-btn-sm" id="bp-clear-counts">清零</button></div>
          <p id="bp-counts" style="margin:0 0 6px;"></p>
          <p class="bp-muted" style="margin:0 0 8px;">仅统计面板使用情况，不上传，不区分账号。</p>
          <a class="bp-btn" id="bp-star" href="${PROJECT_URL}" target="_blank" rel="noopener noreferrer">⭐ 在 GitHub 支持项目</a>
        </div>`;
      const update = () => {
        const { days, opens, searches } = Discovery.usage();
        slot.querySelector('#bp-counts').textContent = `使用 ${days} 天 · 打开面板 ${opens} 次 · 探索点击 ${searches} 次`;
      };
      update();
      slot.querySelector('#bp-shuffle').onclick = () => {
        Discovery.refresh();
        this.renderDiscovery(slot);
      };
      slot.querySelectorAll('.bp-disc-link').forEach((link) => {
        link.onclick = () => { Discovery.record('searches'); update(); };
      });
      slot.querySelectorAll('.bp-disc-like').forEach((btn) => {
        btn.onclick = () => {
          const cat = btn.dataset.cat;
          Discovery.setFeedback(cat, liked.has(cat) ? 'none' : 'like');
          this.toast(liked.has(cat) ? `已取消偏好「${cat}」` : `👍 将多为你推荐「${cat}」`, 'info');
          this.renderDiscovery(slot);
        };
      });
      slot.querySelectorAll('.bp-disc-dislike').forEach((btn) => {
        btn.onclick = () => {
          const cat = btn.dataset.cat;
          Discovery.setFeedback(cat, disliked.has(cat) ? 'none' : 'dislike');
          this.toast(disliked.has(cat) ? `已恢复领域「${cat}」` : `👎 已降低「${cat}」出现频率`, 'info');
          this.renderDiscovery(slot);
        };
      });
      slot.querySelector('#bp-disc-add').onclick = () => {
        const cat = slot.querySelector('#bp-disc-cat').value;
        const topic = slot.querySelector('#bp-disc-topic').value;
        if (!Discovery.addCustomTopic(cat, topic)) return this.toast('请输入有效且不重复的话题', 'warn');
        this.toast(`已加入自定义话题：${topic}`, 'success');
        this.renderDiscovery(slot);
      };
      slot.querySelectorAll('.bp-disc-del').forEach((btn) => {
        btn.onclick = () => {
          Discovery.removeCustomTopic(btn.dataset.topic);
          this.renderDiscovery(slot);
        };
      });
      slot.querySelector('#bp-clear-counts').onclick = () => {
        GM_deleteValue('bp_local_usage');
        update();
      };
      slot.querySelector('#bp-star').onclick = () => GM_setValue('bp_star_prompt_seen', true);
    },

    // ---------- 子视图: 放映室工具箱 ----------
    renderLabTab(body) {
      const ab = PlayerEngine.abLoop;
      const vis = PlayerEngine.visual;
      const videoKey = UrlCleaner.getVideoKey();
      const bookmarks = Store.getBookmarks(videoKey);

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title">
            <span>📸 高清原画截图 & 实用工具</span>
            <span class="bp-muted"><span class="bp-kbd">Shift+S</span></span>
          </div>
          <div class="bp-btn-group">
            <button class="bp-btn bp-btn-primary" id="bp-shot-dl" style="flex:1;">📥 下载原图 PNG</button>
            <button class="bp-btn bp-btn-blue" id="bp-shot-copy" style="flex:1;">📋 复制到剪贴板</button>
          </div>
          <div class="bp-btn-group" style="margin-top:6px;">
            <button class="bp-btn bp-btn-sm" id="bp-pip-toggle">🖼️ 画中画 (PiP)</button>
            <button class="bp-btn bp-btn-sm" id="bp-copy-clean-url">🔗 纯净链接</button>
            <button class="bp-btn bp-btn-sm" id="bp-copy-time-url">⏱️ 带进度链接</button>
            <button class="bp-btn bp-btn-sm" id="bp-open-cover">🖼️ 提取封面</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔁 A-B 区间循环复读机</span>
            <span class="bp-muted">${ab.a !== null ? formatTime(ab.a) : '--:--'} → ${ab.b !== null ? formatTime(ab.b) : '--:--'}</span>
          </div>
          <div class="bp-btn-group">
            <button class="bp-btn bp-btn-sm" id="bp-ab-a">标记起点 A</button>
            <button class="bp-btn bp-btn-sm" id="bp-ab-b">标记终点 B</button>
            <button class="bp-btn bp-btn-sm ${ab.enabled ? 'bp-btn-primary' : ''}" id="bp-ab-toggle">${ab.enabled ? '循环中' : '开关'}</button>
            <button class="bp-btn bp-btn-sm" id="bp-ab-clear">清除</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔊 音量增强器 (最高 300%)</span>
            <span style="color:var(--bp-pink); font-weight:700;" id="bp-gain-val">${PlayerEngine.audioGain.level}%</span>
          </div>
          <div class="bp-row">
            <input class="bp-slider" type="range" id="bp-gain-slider" min="100" max="300" step="10" value="${PlayerEngine.audioGain.level}" />
            <button class="bp-btn bp-btn-sm" id="bp-gain-reset">100%</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🎨 画面变换与护眼滤镜</span>
            <button class="bp-btn bp-btn-sm" id="bp-vis-reset">一键还原</button>
          </div>
          <div class="bp-btn-group" style="margin-bottom:9px;">
            <button class="bp-btn bp-btn-sm ${vis.mirror ? 'bp-btn-primary' : ''}" id="bp-vis-mirror">🪞 水平镜像 ${vis.mirror ? '开' : '关'}</button>
            <button class="bp-btn bp-btn-sm ${vis.rotate ? 'bp-btn-blue' : ''}" id="bp-vis-rotate">🔄 旋转 90° (${vis.rotate}°)</button>
          </div>
          <div class="bp-filter-row">
            <span>亮度</span>
            <input class="bp-slider" type="range" id="bp-f-bri" min="40" max="180" value="${vis.brightness}" />
            <span class="bp-muted" id="bp-f-bri-v">${vis.brightness}%</span>
          </div>
          <div class="bp-filter-row">
            <span>对比度</span>
            <input class="bp-slider" type="range" id="bp-f-con" min="50" max="180" value="${vis.contrast}" />
            <span class="bp-muted" id="bp-f-con-v">${vis.contrast}%</span>
          </div>
          <div class="bp-filter-row">
            <span>饱和度</span>
            <input class="bp-slider" type="range" id="bp-f-sat" min="0" max="200" value="${vis.saturate}" />
            <span class="bp-muted" id="bp-f-sat-v">${vis.saturate}%</span>
          </div>
          <div class="bp-filter-row" style="margin-bottom:0;">
            <span>护眼暖光</span>
            <input class="bp-slider" type="range" id="bp-f-warm" min="0" max="55" value="${vis.warm}" />
            <span class="bp-muted" id="bp-f-warm-v">${vis.warm}%</span>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>📌 本视频时间书签 (${bookmarks.length})</span>
          </div>
          <div class="bp-row">
            <input class="bp-input" id="bp-bm-input" placeholder="输入笔记内容，标记当前时间点..." style="flex:1;" />
            <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-bm-add">+ 打点</button>
          </div>
          ${bookmarks.length > 0 ? `
            <div class="bp-bm-list">
              ${bookmarks
                .map(
                  (bm) => `
                <div class="bp-bm-item" data-time="${bm.time}">
                  <span class="bp-bm-time">${formatTime(bm.time)}</span>
                  <span class="bp-bm-note" title="${escapeHtml(bm.note)}">${escapeHtml(bm.note)}</span>
                  <button class="bp-icon-btn bp-bm-del" data-id="${escapeHtml(bm.id)}" style="width:20px;height:20px;font-size:11px;">✕</button>
                </div>`
                )
                .join('')}
            </div>
          ` : ''}
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔍 字幕文本搜索与空降</span>
            <button class="bp-btn bp-btn-sm" id="bp-sub-load">${SubtitleEngine.loading ? '加载中...' : '拉取字幕'}</button>
          </div>
          ${SubtitleEngine.error ? `<div class="bp-muted" style="margin-bottom:6px;color:#fcd34d;">${escapeHtml(SubtitleEngine.error)}</div>` : ''}
          ${SubtitleEngine.tracks.length > 0 && SubtitleEngine.key === videoKey ? `
            <div class="bp-row" style="margin-bottom:6px;gap:5px;">
              <select class="bp-select" id="bp-sub-track" style="max-width:128px;">
                ${SubtitleEngine.tracks.map((t, i) => `<option value="${i}" ${i === SubtitleEngine.activeIdx ? 'selected' : ''}>${escapeHtml(t.lan_doc || t.lan || `字幕${i + 1}`)}</option>`).join('')}
              </select>
              <input class="bp-input" id="bp-sub-query" placeholder="输入关键词定位台词..." value="${escapeHtml(SubtitleEngine.query)}" style="flex:1;" />
            </div>
            <div class="bp-bm-list" id="bp-sub-results"></div>
          ` : `<div class="bp-muted">点击「拉取字幕」即可搜索台词并一键空降时间点。</div>`}
        </div>
      `;

      // 截图 & 快捷工具
      body.querySelector('#bp-shot-dl')?.addEventListener('click', () => PlayerEngine.takeScreenshot({ copyToClipboard: false }));
      body.querySelector('#bp-shot-copy')?.addEventListener('click', () => PlayerEngine.takeScreenshot({ copyToClipboard: true }));

      const copyUrl = (withTime) => {
        const media = PlayerEngine.getMediaElement();
        const sec = withTime && media ? media.currentTime : null;
        const clean = UrlCleaner.clean(window.location.href, sec);
        if (typeof GM_setClipboard === 'function') GM_setClipboard(clean);
        else navigator.clipboard?.writeText(clean);
        this.toast(withTime ? `已复制带时间戳纯净链接 (${formatTime(sec || 0)})` : '已复制纯净无追踪链接', 'success');
      };
      body.querySelector('#bp-pip-toggle')?.addEventListener('click', () => PlayerEngine.togglePictureInPicture());
      body.querySelector('#bp-copy-clean-url')?.addEventListener('click', () => copyUrl(false));
      body.querySelector('#bp-copy-time-url')?.addEventListener('click', () => copyUrl(true));
      body.querySelector('#bp-open-cover')?.addEventListener('click', () => {
        const cover = PlayerEngine.getCoverUrl();
        if (!cover) return this.toast('当前页面未检测到高清封面地址', 'warn');
        window.open(cover, '_blank', 'noopener');
      });

      // A-B 循环
      body.querySelector('#bp-ab-a')?.addEventListener('click', () => PlayerEngine.setLoopPointA());
      body.querySelector('#bp-ab-b')?.addEventListener('click', () => PlayerEngine.setLoopPointB());
      body.querySelector('#bp-ab-toggle')?.addEventListener('click', () => PlayerEngine.toggleAbLoop());
      body.querySelector('#bp-ab-clear')?.addEventListener('click', () => PlayerEngine.clearAbLoop());

      // 音量增益
      const gainSlider = body.querySelector('#bp-gain-slider');
      const gainVal = body.querySelector('#bp-gain-val');
      gainSlider?.addEventListener('input', () => {
        const v = Number(gainSlider.value);
        gainVal.textContent = `${v}%`;
        PlayerEngine.setVolumeBoost(v);
      });
      body.querySelector('#bp-gain-reset')?.addEventListener('click', () => {
        gainSlider.value = '100';
        gainVal.textContent = '100%';
        PlayerEngine.setVolumeBoost(100);
      });

      // 画面变换与滤镜
      body.querySelector('#bp-vis-mirror')?.addEventListener('click', () => {
        PlayerEngine.visual.mirror = !PlayerEngine.visual.mirror;
        PlayerEngine.applyVisualTransform();
        this.renderLabTab(body);
      });
      body.querySelector('#bp-vis-rotate')?.addEventListener('click', () => {
        PlayerEngine.visual.rotate = (PlayerEngine.visual.rotate + 90) % 360;
        PlayerEngine.applyVisualTransform();
        this.renderLabTab(body);
      });
      body.querySelector('#bp-vis-reset')?.addEventListener('click', () => {
        PlayerEngine.resetVisual();
        this.renderLabTab(body);
      });

      const bindFilter = (id, key) => {
        const el = body.querySelector(`#${id}`);
        const label = body.querySelector(`#${id}-v`);
        el?.addEventListener('input', () => {
          PlayerEngine.visual[key] = Number(el.value);
          if (label) label.textContent = `${el.value}%`;
          PlayerEngine.applyVisualTransform();
        });
      };
      bindFilter('bp-f-bri', 'brightness');
      bindFilter('bp-f-con', 'contrast');
      bindFilter('bp-f-sat', 'saturate');
      bindFilter('bp-f-warm', 'warm');

      // 书签
      const addBm = () => {
        const inp = body.querySelector('#bp-bm-input');
        PlayerEngine.addBookmark(inp?.value || '');
        if (inp) inp.value = '';
        this.renderLabTab(body);
      };
      body.querySelector('#bp-bm-add')?.addEventListener('click', addBm);
      body.querySelector('#bp-bm-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addBm();
      });

      body.querySelectorAll('.bp-bm-item').forEach((item) => {
        item.addEventListener('click', (e) => {
          const del = e.target.closest('.bp-bm-del');
          if (del) {
            e.stopPropagation();
            const next = Store.getBookmarks(videoKey).filter((x) => x.id !== del.dataset.id);
            Store.saveBookmarks(videoKey, next);
            this.renderLabTab(body);
            return;
          }
          PlayerEngine.seekTo(parseFloat(item.dataset.time));
        });
      });

      // 字幕搜索与空降
      const renderSubResults = () => {
        const box = body.querySelector('#bp-sub-results');
        if (!box) return;
        const hits = SubtitleEngine.search(SubtitleEngine.query);
        if (hits.length === 0) {
          box.innerHTML = `<div class="bp-muted" style="padding:4px;">未匹配到相关台词</div>`;
          return;
        }
        box.innerHTML = hits
          .map(
            (c) => `
          <div class="bp-bm-item bp-sub-item" data-time="${c.from}">
            <span class="bp-bm-time">${formatTime(c.from)}</span>
            <span class="bp-bm-note" title="${escapeHtml(c.content)}">${escapeHtml(c.content)}</span>
          </div>`
          )
          .join('');
        box.querySelectorAll('.bp-sub-item').forEach((el) => {
          el.addEventListener('click', () => PlayerEngine.seekTo(parseFloat(el.dataset.time)));
        });
      };
      body.querySelector('#bp-sub-load')?.addEventListener('click', async () => {
        await SubtitleEngine.loadForCurrentVideo({ trackIdx: SubtitleEngine.activeIdx, force: true });
        this.renderLabTab(body);
      });
      body.querySelector('#bp-sub-track')?.addEventListener('change', async (e) => {
        await SubtitleEngine.loadForCurrentVideo({ trackIdx: Number(e.target.value) || 0, force: false });
        this.renderLabTab(body);
      });
      body.querySelector('#bp-sub-query')?.addEventListener('input', (e) => {
        SubtitleEngine.query = e.target.value;
        renderSubResults();
      });
      renderSubResults();
    },

    // ---------- Tab 4: 增强与净化设置 ----------
    renderSettingsTab(body) {
      const s = Store.getSettings();

      const toggleRow = (id, title, desc, checked) => `
        <div class="bp-toggle-row">
          <div>
            <div class="bp-toggle-label">${title}</div>
            <div class="bp-toggle-desc">${desc}</div>
          </div>
          <label class="bp-switch">
            <input type="checkbox" id="${id}" ${checked ? 'checked' : ''} />
            <span class="bp-switch-slider"></span>
          </label>
        </div>
      `;

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title"><span>📺 播放与界面偏好</span></div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">打开视频自动切换画面模式</div>
              <div class="bp-toggle-desc">省去每次手动点宽屏或网页全屏</div>
            </div>
            <select class="bp-select" id="bp-set-screen">
              <option value="none" ${s.autoScreenMode === 'none' ? 'selected' : ''}>默认不改</option>
              <option value="wide" ${s.autoScreenMode === 'wide' ? 'selected' : ''}>自动宽屏</option>
              <option value="web" ${s.autoScreenMode === 'web' ? 'selected' : ''}>自动网页全屏</option>
            </select>
          </div>
          ${toggleRow('bp-set-protect-logout', '🛡️ 保护官方退出按钮', '点击 B 站原生「退出登录」时提醒，防止服务端注销已存账号', s.protectNativeLogout)}
          ${toggleRow('bp-set-auto-capture', '💾 自动同步当前账号', '打开 B 站时自动保存/更新当前已登录账号凭证', s.autoCaptureAccount)}
          ${toggleRow('bp-set-native-rate', '⚡ 注入 B 站原生倍速菜单', '将自定义倍速直接显示在播放器右下角倍速列表中', s.injectNativeRateMenu)}
          ${toggleRow('bp-set-auto-quality', '📺 自动选择最高可用画质', '打开视频自动切换当前账号权限内的最高清晰度', s.autoBestQuality)}
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🔊 播放器滚轮调节音量</div>
              <div class="bp-toggle-desc">默认仅全屏与网页全屏生效，普通/宽屏模式正常下滑看评论区</div>
            </div>
            <select class="bp-select" id="bp-set-wheel-mode">
              <option value="fullscreen" ${(s.wheelVolume && s.wheelVolumeFullOnly !== false) ? 'selected' : ''}>仅全屏 / 网页全屏</option>
              <option value="always" ${(s.wheelVolume && s.wheelVolumeFullOnly === false) ? 'selected' : ''}>所有模式均生效</option>
              <option value="off" ${!s.wheelVolume ? 'selected' : ''}>关闭</option>
            </select>
          </div>
          ${toggleRow('bp-set-hide-fullscreen', '全屏时隐藏悬浮胶囊', '支持全屏和网页全屏，退出后恢复原设置', s.hidePillFullscreen)}
          ${toggleRow('bp-set-dock', '🧲 悬浮胶囊闲置半透明贴边', '减少对屏幕右侧内容的视觉占用', s.autoDockPill)}
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>💾 配置备份与迁移（不含账号 Cookie）</span></div>
          <div class="bp-btn-group" style="margin-bottom:6px;">
            <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-cfg-export" style="flex:1;">📤 导出配置 JSON</button>
            <button class="bp-btn bp-btn-sm" id="bp-cfg-toggle-import" style="flex:1;">📥 导入配置 JSON</button>
          </div>
          <div id="bp-cfg-import-box" style="display:none;margin-top:6px;">
            <textarea class="bp-textarea" id="bp-cfg-import-text" placeholder="粘贴导出的 BiliPulse 配置 JSON..."></textarea>
            <div class="bp-btn-group" style="margin-top:6px;justify-content:flex-end;">
              <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-cfg-import-apply">确认导入并生效</button>
            </div>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>🧹 页面纯净模式</span></div>
          ${toggleRow('bp-set-home-carousel', '隐藏首页大轮播', '用原生推荐视频填满左侧空间，保留顶部横幅和换一换', s.hideHomeCarousel)}
          ${toggleRow('bp-set-home-ads', '屏蔽首页推广', '隐藏信息流广告卡片和右侧工具栏的活动浮标', s.hideHomeAds)}
          ${toggleRow('bp-set-right-promo', '隐藏播放页右侧活动/推广横幅', '专注评论区与推荐视频', s.hideRightPromo)}
          ${toggleRow('bp-set-dl-tip', '隐藏下载客户端提示条', '清理顶栏和底部诱导下载弹窗', s.hideDownloadTip)}
          ${toggleRow('bp-set-end-overlay', '屏蔽播完遮挡推荐弹窗', '片尾不弹出推荐浮层挡画面', s.hideEndOverlay)}
          ${toggleRow('bp-set-close-login', '自动关闭催登录弹窗', '游客模式浏览时自动关掉登录遮罩', s.autoCloseLoginModal)}
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>🚫 首页与搜索关键词 / UP 主屏蔽</span></div>
          <div class="bp-row" style="margin-bottom:6px;gap:5px;">
            <input class="bp-input" id="bp-kw-input" placeholder="输入关键词、up:UP名 或 /正则/i..." style="flex:1;" />
            <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-kw-add">+ 添加</button>
          </div>
          <div class="bp-chip-grid" id="bp-kw-list">
            ${(s.filterKeywords || []).length > 0
              ? (s.filterKeywords || []).map((kw) => `
                <span class="bp-chip" style="padding:3px 8px;display:inline-flex;align-items:center;gap:4px;">
                  <span>${escapeHtml(kw)}</span>
                  <button class="bp-chip-del" data-kw="${escapeHtml(kw)}" title="移除规则">×</button>
                </span>`).join('')
              : `<span class="bp-muted">暂无屏蔽词，支持普通词、<code>up:作者名</code>、<code>/正则/i</code></span>`
            }
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>⌨️ 快捷键自定义与冲突检测</span>
            <button class="bp-btn bp-btn-sm" id="bp-hk-reset">恢复默认</button>
          </div>
          ${(() => {
            const conflicts = HotkeyUtils.detectConflicts(s.hotkeys, s.sprintKey);
            if (!conflicts.length) return '';
            const msgs = conflicts.map((c) => {
              const names = c.actions.map((a) => HotkeyUtils.ACTION_LABELS[a] || a).join(' / ');
              return `<b>${escapeHtml(HotkeyUtils.formatLabel(c.combo))}</b> 冲突：${escapeHtml(names)}`;
            });
            return `<div class="bp-alert" style="margin-bottom:8px;">⚠️ ${msgs.join('<br/>')}</div>`;
          })()}
          <div style="display:grid; grid-template-columns: 1fr; gap:5px; font-size:11.5px; color:#d1d5db;">
            ${Object.keys(DEFAULT_HOTKEYS).map((action) => `
              <div class="bp-row" style="padding:3px 0; gap:6px;">
                <span style="flex:1;">${escapeHtml(HotkeyUtils.ACTION_LABELS[action] || action)}</span>
                <button class="bp-btn bp-btn-sm bp-hk-rec" data-action="${action}" style="min-width:86px; font-family:monospace;">${escapeHtml(HotkeyUtils.formatLabel(s.hotkeys?.[action] || ''))}</button>
                <button class="bp-icon-btn bp-hk-clear" data-action="${action}" title="清除绑定" style="width:22px;height:22px;font-size:11px;">✕</button>
              </div>
            `).join('')}
          </div>
          <div class="bp-muted" style="margin-top:6px;">
            保留键：<span class="bp-kbd">Alt+1~9</span> 秒切第 1~9 个账号 · <span class="bp-kbd">长按 ${escapeHtml(HotkeyUtils.formatLabel(s.sprintKey))}</span> 冲刺倍速（在「倍速」页设置）。点击键位按钮后按下新组合键即可录入，<code>Esc</code> 取消。
          </div>
        </div>
      `;

      body.querySelector('#bp-set-screen')?.addEventListener('change', (e) => {
        Store.saveSettings({ autoScreenMode: e.target.value });
        PlayerEngine.autoScreenDoneForUrl = '';
        PlayerEngine.applyAutoScreenMode();
      });

      const bindToggle = (id, key, onChange) => {
        body.querySelector(`#${id}`)?.addEventListener('change', (e) => {
          Store.saveSettings({ [key]: e.target.checked });
          onChange?.(e.target.checked);
        });
      };

      bindToggle('bp-set-protect-logout', 'protectNativeLogout');
      bindToggle('bp-set-auto-capture', 'autoCaptureAccount');
      bindToggle('bp-set-native-rate', 'injectNativeRateMenu', () => {
        PageEnhancer.apply();
        PlayerEngine.injectNativeRateMenu();
      });
      bindToggle('bp-set-auto-quality', 'autoBestQuality', () => {
        PlayerEngine.autoQualityDoneForUrl = '';
        PlayerEngine.applyAutoBestQuality();
      });
      body.querySelector('#bp-set-wheel-mode')?.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'fullscreen') Store.saveSettings({ wheelVolume: true, wheelVolumeFullOnly: true });
        else if (val === 'always') Store.saveSettings({ wheelVolume: true, wheelVolumeFullOnly: false });
        else Store.saveSettings({ wheelVolume: false });
      });
      bindToggle('bp-set-hide-fullscreen', 'hidePillFullscreen', () => this.syncPillVisibility());
      bindToggle('bp-set-dock', 'autoDockPill', () => this.updatePill());

      body.querySelector('#bp-cfg-export')?.addEventListener('click', () => {
        const text = JSON.stringify(Store.exportAllConfig(), null, 2);
        if (typeof GM_setClipboard === 'function') GM_setClipboard(text);
        else navigator.clipboard?.writeText(text);
        this.toast('📤 已复制配置 JSON 到剪贴板（不含账号 Cookie）', 'success');
      });
      body.querySelector('#bp-cfg-toggle-import')?.addEventListener('click', () => {
        const box = body.querySelector('#bp-cfg-import-box');
        if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
      });
      body.querySelector('#bp-cfg-import-apply')?.addEventListener('click', () => {
        const text = body.querySelector('#bp-cfg-import-text')?.value?.trim() || '';
        const res = Store.importAllConfig(text);
        if (!res.ok) return this.toast(res.error, 'error');
        PageEnhancer.apply();
        ThemePack.apply();
        PlayerEngine.injectNativeRateMenu();
        this.refreshAll();
        this.toast(`✅ 已成功导入：${res.summary}`, 'success');
      });
      bindToggle('bp-set-home-carousel', 'hideHomeCarousel', () => PageEnhancer.apply());
      bindToggle('bp-set-home-ads', 'hideHomeAds', () => PageEnhancer.apply());
      bindToggle('bp-set-right-promo', 'hideRightPromo', () => PageEnhancer.apply());
      bindToggle('bp-set-dl-tip', 'hideDownloadTip', () => PageEnhancer.apply());
      bindToggle('bp-set-end-overlay', 'hideEndOverlay', () => PageEnhancer.apply());
      bindToggle('bp-set-close-login', 'autoCloseLoginModal', () => PageEnhancer.apply());

      // 首页与搜索关键词 / UP 主屏蔽
      const addKw = () => {
        const inp = body.querySelector('#bp-kw-input');
        const val = (inp?.value || '').trim();
        if (!val) return;
        const cur = Store.getSettings().filterKeywords || [];
        const next = PageEnhancer.normalizeKeywords([...cur, val]);
        Store.saveSettings({ filterKeywords: next });
        PageEnhancer.applyKeywordFilter(document);
        this.renderSettingsTab(body);
        this.toast(`🚫 已添加屏蔽规则：${val}`, 'success');
      };
      body.querySelector('#bp-kw-add')?.addEventListener('click', addKw);
      body.querySelector('#bp-kw-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addKw();
      });
      body.querySelectorAll('#bp-kw-list .bp-chip-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.dataset.kw;
          const next = (Store.getSettings().filterKeywords || []).filter((k) => k !== target);
          Store.saveSettings({ filterKeywords: next });
          PageEnhancer.applyKeywordFilter(document);
          this.renderSettingsTab(body);
        });
      });

      // 自定义快捷键与冲突检测
      body.querySelector('#bp-hk-reset')?.addEventListener('click', () => {
        Store.saveSettings({ hotkeys: { ...DEFAULT_HOTKEYS } });
        this.renderSettingsTab(body);
        this.toast('⌨️ 已恢复默认快捷键', 'info');
      });
      body.querySelectorAll('.bp-hk-clear').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.action;
          const next = { ...(Store.getSettings().hotkeys || DEFAULT_HOTKEYS), [action]: '' };
          Store.saveSettings({ hotkeys: next });
          this.renderSettingsTab(body);
        });
      });
      body.querySelectorAll('.bp-hk-rec').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.action;
          btn.textContent = '按下按键...';
          btn.classList.add('bp-btn-primary');
          const onKey = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (ev.code === 'Escape') {
              document.removeEventListener('keydown', onKey, true);
              this.renderSettingsTab(body);
              return;
            }
            if (ev.code === 'Backspace' || ev.code === 'Delete') {
              document.removeEventListener('keydown', onKey, true);
              const next = { ...(Store.getSettings().hotkeys || DEFAULT_HOTKEYS), [action]: '' };
              Store.saveSettings({ hotkeys: next });
              this.renderSettingsTab(body);
              return;
            }
            const combo = HotkeyUtils.fromKeyboardEvent(ev);
            if (!combo) return;
            document.removeEventListener('keydown', onKey, true);
            const next = { ...(Store.getSettings().hotkeys || DEFAULT_HOTKEYS), [action]: combo };
            Store.saveSettings({ hotkeys: next });
            const conflicts = HotkeyUtils.detectConflicts(next, Store.getSettings().sprintKey);
            this.renderSettingsTab(body);
            if (conflicts.length > 0) {
              this.toast(`⚠️ 快捷键 ${HotkeyUtils.formatLabel(combo)} 存在冲突，请在面板中调整`, 'warn');
            } else {
              this.toast(`⌨️ 已绑定：${HotkeyUtils.formatLabel(combo)}`, 'success');
            }
          };
          document.addEventListener('keydown', onKey, true);
        });
      });
    },
  };

  // ============================================================================
  // 10. 启动初始化 & 跨标签页实时同步
  // ============================================================================
  function bootstrap() {
    PageEnhancer.apply();
    ThemePack.apply();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && ThemePack.nightTimer !== null) ThemePack.apply();
    });
    UIManager.init();
    UIManager.syncPanelTheme();

    AccountManager.onStateChange = () => UIManager.refreshAll();
    PlayerEngine.onSpeedChange = () => UIManager.updatePill();
    PlayerEngine.onVideoContextChange = () => {
      // 路由切换时清理旧视频的解析缓存；仅在切换至不同稿件/合集时重置批量队列
      if (MediaDownloader.resolvedKey !== UrlCleaner.getVideoKey()) {
        MediaDownloader.resetResolution();
      }
      if (
        !MediaDownloader.batch.running &&
        MediaDownloader.batch.catalogRootKey &&
        MediaDownloader.batch.catalogRootKey !== MediaDownloader.getBatchRootKey()
      ) {
        MediaDownloader.resetBatchCatalog();
      }
      if (SubtitleEngine.key !== UrlCleaner.getVideoKey()) {
        SubtitleEngine.reset();
      }
      if (UIManager.drawerOpen && (UIManager.activeTab === 'more' || UIManager.activeTab === 'download')) {
        UIManager.renderActiveTab();
      }
    };

    let lastTaskActive = false;
    MediaDownloader.onStateChange = () => {
      const nowActive = MediaDownloader.task.active;
      if (nowActive && lastTaskActive) {
        UIManager.updateDownloadProgressDom();
      } else {
        lastTaskActive = nowActive;
        if (UIManager.drawerOpen && UIManager.activeTab === 'download') {
          UIManager.renderActiveTab();
        }
      }
    };

    AccountManager.init();
    AccountManager.installNativeLogoutGuard();
    PlayerEngine.init();

    // 跨标签页实时同步账号切换与账号库变更
    if (typeof GM_addValueChangeListener === 'function') {
      GM_addValueChangeListener(STORAGE_KEYS.SWITCH_EVENT, (_name, _oldVal, newVal, remote) => {
        if (!remote || !newVal) return;
        AccountManager.currentNav = newVal.uid ? { ...newVal, isLogin: true } : { isLogin: false };
        AccountManager.syncBilibiliHeaderDom(AccountManager.currentNav);
        UIManager.refreshAll();
        UIManager.toast(newVal.uid ? `已同步其他标签页切换至「${newVal.uname || newVal.uid}」` : '其他标签页已清除登录状态', 'info');
      });

      GM_addValueChangeListener(STORAGE_KEYS.ACCOUNTS, (_name, _oldVal, _newVal, remote) => {
        if (remote) UIManager.refreshAll();
      });

      GM_addValueChangeListener(STORAGE_KEYS.SETTINGS, (_name, _oldVal, _newVal, remote) => {
        if (remote) {
          PageEnhancer.apply();
          ThemePack.apply();
          PlayerEngine.injectNativeRateMenu();
          UIManager.refreshAll();
        }
      });
    }
  }

  // 只在没有文档的 Node 测试环境中开放内部模块。
  if (isTest) {
    globalThis.__BILIPULSE_TEST_HOOK__({
      QRCodeEngine, CookieParser, SpeedUtils, HotkeyUtils, UrlCleaner, WbiSigner, Fmp4Muxer, ThemePack,
      GLASS_PRESETS, formatTime, DEFAULT_HOTKEYS, DEFAULT_SETTINGS, STORAGE_KEYS, AccountManager, Store,
      UIManager, MediaDownloader, PlayerEngine, PageEnhancer, Discovery, SubtitleEngine,
    });
    return;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
})();
