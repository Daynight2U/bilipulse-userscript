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
