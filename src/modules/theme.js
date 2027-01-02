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
