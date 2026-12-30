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
