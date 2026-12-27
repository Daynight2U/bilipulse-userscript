  // ============================================================================
  // 3. 工具函数：Cookie 解析、链接净化、倍速规范化、时间格式化
  // ============================================================================
  const CookieParser = {
    parseSetCookieHeaders(rawHeaders) {
      const result = {};
      if (!rawHeaders) return result;
      const lines = rawHeaders.split(/\r?\n/);
      for (const line of lines) {
        const match = line.match(/^set-cookie:\s*([^=;\s]+)=([^;]*)/i);
        if (!match) continue;
        const name = match[1].trim();
        const value = match[2].trim();
        if (AUTH_COOKIE_NAMES.includes(name) && value) {
          result[name] = value;
        }
      }
      return result;
    },

    parsePollUrlCookies(pollUrl) {
      const result = {};
      if (!pollUrl) return result;
      try {
        const u = new URL(pollUrl);
        for (const name of AUTH_COOKIE_NAMES) {
          const val = u.searchParams.get(name);
          if (val) result[name] = val;
        }
      } catch {
        // ignore invalid url
      }
      return result;
    },

    parseManualCookieString(str) {
      const result = {};
      if (!str || typeof str !== 'string') return result;
      const cleaned = str.trim().replace(/^Cookie:\s*/i, '');
      const parts = cleaned.split(';');
      for (const part of parts) {
        const eqIdx = part.indexOf('=');
        if (eqIdx <= 0) continue;
        const name = part.slice(0, eqIdx).trim();
        const val = part.slice(eqIdx + 1).trim();
        if (AUTH_COOKIE_NAMES.includes(name) && val) {
          result[name] = val;
        }
      }
      return result;
    },

    buildCookieHeader(cookieMap) {
      return Object.entries(cookieMap)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    },
  };

  const SpeedUtils = {
    MIN: 0.1,
    MAX: 16.0,

    clamp(rate) {
      const n = Number(rate);
      if (!Number.isFinite(n)) return 1.0;
      const clamped = Math.min(this.MAX, Math.max(this.MIN, n));
      return Math.round(clamped * 100) / 100;
    },

    format(rate) {
      const r = this.clamp(rate);
      if (Number.isInteger(r)) return `${r.toFixed(1)}x`;
      const s = r.toFixed(2).replace(/0$/, '');
      return `${s}x`;
    },

    normalizePresets(list) {
      const set = new Set();
      if (Array.isArray(list)) {
        for (const item of list) {
          const val = this.clamp(item);
          if (val >= this.MIN && val <= this.MAX) set.add(val);
        }
      }
      if (!set.has(1.0)) set.add(1.0);
      return Array.from(set).sort((a, b) => a - b);
    },
  };

  const HotkeyUtils = {
    MODIFIER_CODES: new Set([
      'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
      'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight',
    ]),

    ACTION_LABELS: {
      toggleDrawer: '打开/关闭面板',
      openAccounts: '快速切号面板',
      openDownload: '音视频下载页',
      togglePip: '切换画中画 (PiP)',
      speedUp: '提高倍速',
      speedDown: '降低倍速',
      speedToggle: '1.0x ↔ 自定义倍速',
      screenshot: '高清原画截图',
      sprint: '长按冲刺倍速',
      accountQuickSwitch: '秒切第 1~9 个账号',
    },

    normalizeCombo(raw) {
      if (!raw || typeof raw !== 'string') return '';
      const parts = raw.split('+').map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) return '';
      let ctrl = false, alt = false, shift = false, meta = false;
      let code = '';
      for (const p of parts) {
        const lower = p.toLowerCase();
        if (lower === 'ctrl' || lower === 'control') ctrl = true;
        else if (lower === 'alt' || lower === 'option') alt = true;
        else if (lower === 'shift') shift = true;
        else if (lower === 'meta' || lower === 'cmd' || lower === 'command') meta = true;
        else code = p;
      }
      if (!code || this.MODIFIER_CODES.has(code)) return '';
      const out = [];
      if (ctrl) out.push('Ctrl');
      if (alt) out.push('Alt');
      if (shift) out.push('Shift');
      if (meta) out.push('Meta');
      out.push(code);
      return out.join('+');
    },

    fromKeyboardEvent(e) {
      if (!e || !e.code || this.MODIFIER_CODES.has(e.code)) return '';
      const out = [];
      if (e.ctrlKey) out.push('Ctrl');
      if (e.altKey) out.push('Alt');
      if (e.shiftKey) out.push('Shift');
      if (e.metaKey) out.push('Meta');
      out.push(e.code);
      return out.join('+');
    },

    matches(e, combo) {
      const norm = this.normalizeCombo(combo);
      if (!norm || !e || !e.code) return false;
      const parts = norm.split('+');
      const code = parts[parts.length - 1];
      const needCtrl = parts.includes('Ctrl');
      const needAlt = parts.includes('Alt');
      const needShift = parts.includes('Shift');
      const needMeta = parts.includes('Meta');
      return (
        e.code === code &&
        Boolean(e.ctrlKey) === needCtrl &&
        Boolean(e.altKey) === needAlt &&
        Boolean(e.shiftKey) === needShift &&
        Boolean(e.metaKey) === needMeta
      );
    },

    formatLabel(combo) {
      const norm = this.normalizeCombo(combo);
      if (!norm) return '未绑定';
      const keyMap = {
        Backquote: '`',
        ArrowRight: '→',
        ArrowLeft: '←',
        ArrowUp: '↑',
        ArrowDown: '↓',
        BracketLeft: '[',
        BracketRight: ']',
        Space: 'Space',
        Minus: '-',
        Equal: '=',
        Slash: '/',
        Backslash: '\\',
        Comma: ',',
        Period: '.',
        Semicolon: ';',
        Quote: "'",
      };
      return norm.split('+').map((p) => {
        if (keyMap[p]) return keyMap[p];
        if (p.startsWith('Key')) return p.slice(3);
        if (p.startsWith('Digit')) return p.slice(5);
        return p;
      }).join('+');
    },

    detectConflicts(hotkeys = {}, sprintKey = '') {
      const map = new Map();
      const add = (raw, action) => {
        const norm = this.normalizeCombo(raw);
        if (!norm) return;
        if (!map.has(norm)) map.set(norm, []);
        map.get(norm).push(action);
      };
      for (const [action, combo] of Object.entries(hotkeys || {})) {
        add(combo, action);
      }
      if (sprintKey) add(sprintKey, 'sprint');
      for (let i = 1; i <= 9; i++) {
        const reserved = `Alt+Digit${i}`;
        if (map.has(reserved)) map.get(reserved).push('accountQuickSwitch');
      }
      const conflicts = [];
      for (const [combo, actions] of map.entries()) {
        if (actions.length >= 2) {
          conflicts.push({ combo, actions });
        }
      }
      return conflicts;
    },
  };

  const UrlCleaner = {
    clean(rawUrl, appendSeconds = null) {
      try {
        const u = new URL(rawUrl);
        for (const key of Array.from(u.searchParams.keys())) {
          if (TRACKING_QUERY_PARAMS.has(key) || key.startsWith('utm_')) {
            u.searchParams.delete(key);
          }
        }
        if (appendSeconds !== null && Number.isFinite(appendSeconds) && appendSeconds >= 1) {
          u.searchParams.set('t', String(Math.floor(appendSeconds)));
        }
        return u.toString();
      } catch {
        return rawUrl;
      }
    },

    getVideoKey(loc = window.location) {
      const path = loc.pathname || '';
      const bvMatch = path.match(/\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
      if (bvMatch) {
        const p = new URLSearchParams(loc.search).get('p');
        return p && p !== '1' ? `${bvMatch[1]}_p${p}` : bvMatch[1];
      }
      const epMatch = path.match(/\/bangumi\/play\/((?:ep|ss)\d+)/i);
      if (epMatch) return epMatch[1];
      const cheeseMatch = path.match(/\/cheese\/play\/((?:ep|ss)\d+)/i);
      if (cheeseMatch) return `cheese_${cheeseMatch[1]}`;
      return path;
    },
  };

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeFilename(name) {
    return String(name || 'bilibili_shot')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .trim()
      .slice(0, 80);
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    // 检查 Shadow DOM 内激活元素
    if (el.shadowRoot && el.shadowRoot.activeElement) {
      return isEditableTarget(el.shadowRoot.activeElement);
    }
    return false;
  }
