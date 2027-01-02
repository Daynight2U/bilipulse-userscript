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
