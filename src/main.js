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
