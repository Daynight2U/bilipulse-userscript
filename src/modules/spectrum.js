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
