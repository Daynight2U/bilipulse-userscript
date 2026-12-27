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
