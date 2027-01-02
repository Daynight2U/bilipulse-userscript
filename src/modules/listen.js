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
