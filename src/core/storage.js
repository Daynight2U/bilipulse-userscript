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
        version: '1.7.1',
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
