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
