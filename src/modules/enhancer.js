  // ============================================================================
  // 8. 页面净化与体验增强 (纯 CSS 开关，不破坏 B 站核心布局)
  // ============================================================================
  const PageEnhancer = {
    styleEl: null,
    CARD_SELECTOR: '.bili-video-card, .feed-card, .bili-feed-card, .video-list-item',
    hasActiveKeywords: false,
    textObserver: null,

    apply() {
      const s = Store.getSettings();
      this.autoCloseLoginModal = s.autoCloseLoginModal;
      this.hasActiveKeywords = this.normalizeKeywords(s.filterKeywords).length > 0;
      const rules = [`
        button.bp-listen {
          display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box;
          flex: none; align-self: center; margin: 0; padding: 0 6px; border: 0;
          cursor: pointer; color: white; background: transparent; font: inherit; line-height: 1;
          white-space: nowrap; text-shadow: 0 1px 3px #000;
        }
        .bp-listen:hover, .bp-listen[aria-pressed="true"] { color: #62dcff; }
        .bp-listen-panel {
          position: absolute; inset: 0; z-index: 100; pointer-events: none;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          gap: 14px; background: radial-gradient(ellipse at top, #253659, #0c1020 80%);
          color: #ced8ee; font: 13px system-ui;
        }
        .bp-listen-panel strong { color: white; font-size: 22px; }
        .bp-listen-panel audio { display: block !important; pointer-events: auto; width: min(80%, 480px); }
        .bp-listen-sleep { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px; pointer-events: auto; }
        .bp-listen-sleep button { padding: 4px 10px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.08); color: #e2e8f0; cursor: pointer; font-size: 12px; }
        .bp-listen-sleep button:hover, .bp-listen-sleep button.is-active { background: rgba(98,220,255,0.22); border-color: #62dcff; color: #fff; }
        .bp-listen-sleep-status { font-size: 12px; color: #93c5fd; margin-left: 4px; }
        .bpx-player-video-area:has(> .bp-listen-panel) .bpx-player-control-wrap { z-index: 101; }
      `];
      if (s.injectNativeRateMenu) {
        rules.push('.bpx-player-ctrl-playbackrate-menu { max-height: 360px !important; overflow-y: auto !important; scrollbar-width: thin; }');
      }

      if (s.hideHomeCarousel) {
        // 首页轮播占两行两列，原站按卡片序号留白，并在窄屏隐藏末尾推荐。
        const grid = '.recommended-container_floor-aside > .container';
        const excludeAds = s.hideHomeAds
          ? ':not(.ad-report,.video-card-ad-small,.vcd):not(:has(.bili-video-card__info--ad,.video-card-ad-small,.ad-report,.vcd))'
          : '';
        rules.push(`
          ${grid} > .recommended-swipe {
            display: none !important;
          }
          ${grid} > :is(.feed-card,.bili-video-card,.floor-single-card) {
            margin-top: 0 !important;
          }
          ${grid} > .feed-card${excludeAds}:not([data-bp-kw-hidden="1"]):not(:has([data-bp-kw-hidden="1"])) {
            display: block !important;
          }
        `);
      }

      if (s.hideHomeAds) {
        rules.push(`
          .palette-button-wrap .fixed-card:has(.btn-ad, .pop-ad),
          .feed-card:has(.bili-video-card__info--ad),
          .bili-video-card:has(.bili-video-card__info--ad),
          .bili-feed-card:has(.bili-video-card__info--ad),
          .ad-report,
          .video-card-ad-small,
          .vcd,
          .floor-single-card:has([class*="ad"]) {
            display: none !important;
          }
        `);
      }

      if (s.hideRightPromo) {
        rules.push(`
          #slide_ad,
          .ad-floor-exp,
          .pop-live-small-mode,
          .activity-m-v1,
          .video-page-special-card-small,
          .right-bottom-banner {
            display: none !important;
          }
        `);
      }

      if (s.hideDownloadTip) {
        rules.push(`
          .download-entry,
          .desktop-download-tip,
          .bili-header .download-client-trigger,
          .vip-login-tip {
            display: none !important;
          }
        `);
      }

      if (s.hideEndOverlay) {
        rules.push(`
          .bpx-player-ending-wrap {
            display: none !important;
          }
        `);
      }

      rules.push(`
        [data-bp-kw-hidden="1"],
        .recommended-container_floor-aside > .container > .feed-card[data-bp-kw-hidden="1"],
        .recommended-container_floor-aside > .container > .feed-card:has([data-bp-kw-hidden="1"]) {
          display: none !important;
        }
      `);

      if (!this.styleEl) {
        this.styleEl = document.createElement('style');
        this.styleEl.id = 'bilipulse-enhance-style';
        (document.head || document.documentElement).appendChild(this.styleEl);
      }
      this.styleEl.textContent = rules.join('\n');
      if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        this.applyKeywordFilter(document);
      }
      this.syncKeywordObserver();
    },

    getOutermostCard(node) {
      let cur = node?.nodeType === 1 ? node : node?.parentElement;
      if (!cur || typeof cur.closest !== 'function') return null;
      let outermost = null;
      while (cur) {
        const hit = cur.closest(this.CARD_SELECTOR);
        if (!hit) break;
        outermost = hit;
        cur = hit.parentElement;
      }
      return outermost;
    },

    syncKeywordObserver() {
      const shouldObserve =
        this.hasActiveKeywords &&
        this.isFilterablePage() &&
        typeof MutationObserver === 'function' &&
        typeof document !== 'undefined' &&
        Boolean(document.body);
      if (!shouldObserve) {
        if (this.textObserver) {
          this.textObserver.disconnect();
          this.textObserver = null;
        }
        return;
      }
      if (this.textObserver) return;
      const dirty = new Set();
      let pending = false;
      const flush = () => {
        pending = false;
        if (!this.hasActiveKeywords || !this.isFilterablePage()) {
          dirty.clear();
          return;
        }
        for (const card of dirty) {
          if (card.isConnected) this.applyKeywordFilter(card);
        }
        dirty.clear();
      };
      this.textObserver = new MutationObserver((records) => {
        for (const record of records) {
          const card = this.getOutermostCard(record.target);
          if (!card) continue;
          if (dirty.size < 64) dirty.add(card);
          else { dirty.clear(); dirty.add(document.body); }
          if (!pending) {
            pending = true;
            const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
            raf(flush);
          }
        }
      });
      this.textObserver.observe(document.body, { characterData: true, subtree: true });
    },

    normalizeKeywords(list) {
      if (!Array.isArray(list)) return [];
      const seen = new Set();
      const out = [];
      for (const raw of list) {
        const kw = String(raw || '').trim().slice(0, 120);
        if (!kw) continue;
        const key = kw.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(kw);
      }
      return out;
    },

    matchFilterKeyword(text, keywords, author = '') {
      const list = this.normalizeKeywords(keywords);
      if (!list.length) return null;
      const fullText = String(text || '');
      const fullLower = fullText.toLowerCase();
      const authorLower = String(author || '').toLowerCase();

      for (const rule of list) {
        // 支持 up:作者名 语法精确屏蔽 UP 主
        if (/^up[:：]/i.test(rule)) {
          const target = rule.slice(3).trim().toLowerCase();
          if (!target) continue;
          if (authorLower ? authorLower.includes(target) : fullLower.includes(target)) {
            return rule;
          }
          continue;
        }
        // 支持 /正则/flags 语法，异常正则自动回退到普通文本匹配
        const rxMatch = rule.match(/^\/(.+)\/([a-z]*)$/i);
        if (rxMatch) {
          const flags = rxMatch[2].replace(/g/gi, '') || 'i';
          try {
            const rx = new RegExp(rxMatch[1], flags);
            if (rx.test(fullText)) return rule;
          } catch {
            if (fullLower.includes(rule.toLowerCase())) return rule;
          }
          continue;
        }
        if (fullLower.includes(rule.toLowerCase())) return rule;
      }
      return null;
    },

    isFilterablePage() {
      try {
        const host = location.hostname || '';
        const path = location.pathname || '/';
        if (host === 'search.bilibili.com') return true;
        if (host === 'www.bilibili.com' || host === 'bilibili.com') {
          return path === '/' || path === '/index.html' || path.startsWith('/v/popular') || path.startsWith('/v/');
        }
        return false;
      } catch {
        return false;
      }
    },

    applyKeywordFilter(root = document, { force = false } = {}) {
      if (!root || typeof root.querySelectorAll !== 'function') return { hidden: 0 };
      const s = Store.getSettings();
      const keywords = this.normalizeKeywords(s.filterKeywords);
      this.hasActiveKeywords = keywords.length > 0;
      const cardSelector = this.CARD_SELECTOR;

      if (keywords.length === 0 || (!force && !this.isFilterablePage())) {
        if (typeof root.getAttribute === 'function' && root.getAttribute('data-bp-kw-hidden') === '1') {
          root.removeAttribute('data-bp-kw-hidden');
        }
        root.querySelectorAll('[data-bp-kw-hidden="1"]').forEach((el) => {
          el.removeAttribute('data-bp-kw-hidden');
        });
        this.syncKeywordObserver();
        return { hidden: 0 };
      }

      const outerRoot = this.getOutermostCard(root);
      const scanRoot = outerRoot || root;
      const cardSet = new Set(Array.from(scanRoot.querySelectorAll(cardSelector)));
      if (typeof scanRoot.matches === 'function' && scanRoot.matches(cardSelector)) {
        cardSet.add(scanRoot);
      }
      let hidden = 0;
      for (const card of cardSet) {
        const authorEl = card.querySelector?.('.bili-video-card__info--author, .up-name, .author');
        const author = authorEl?.textContent || '';
        const hit = this.matchFilterKeyword(card.textContent || '', keywords, author);
        if (hit) {
          card.setAttribute('data-bp-kw-hidden', '1');
          hidden++;
        } else if (card.getAttribute('data-bp-kw-hidden') === '1') {
          card.removeAttribute('data-bp-kw-hidden');
        }
      }
      this.syncKeywordObserver();
      return { hidden };
    },

    dismissPluginNotice(node) {
      if (!node || (node.nodeType !== 1 && node.nodeType !== 3)) return;
      const hint = '浏览器插件影响';
      if (!node.textContent?.includes(hint)) return;
      const root = node.nodeType === 3 ? node.parentElement : node;
      if (!root || root.closest('script, style, textarea, [contenteditable="true"]')) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (!walker.currentNode.data.includes(hint)) continue;
        let bar = walker.currentNode.parentElement;
        if (bar.closest('script, style, textarea, [contenteditable="true"]')) continue;
        for (let depth = 0; depth < 5 && bar && bar !== document.body; depth++, bar = bar.parentElement) {
          const text = bar.textContent.replace(/\s/g, '');
          if (text.length > 120) break;
          if (!text.includes('检测到您的页面展示可能受到浏览器插件影响') || !text.includes('插件白名单')) continue;
          const rect = bar.getBoundingClientRect();
          if (rect.top < -10 || rect.top > 100 || rect.height > 80 || rect.height === 0) continue;
          const close = bar.querySelector('[class*="close" i], [aria-label="关闭"], [title="关闭"]');
          if (close && !close.closest('a[href]')) {
            close.click();
            return;
          }
          // 无可辨识关闭按钮时，仅隐藏横跨页顶的提示条，避免误点白名单链接。
          if (rect.width >= window.innerWidth * 0.85 && bar !== document.documentElement) {
            bar.style.setProperty('display', 'none', 'important');
            return;
          }
        }
      }
    },

    dismissLoginModal() {
      const closeBtn = document.querySelector(
        '.bili-mini-close-icon, .login-tip .close-btn, .unlogin-popover .close'
      );
      if (closeBtn) {
        closeBtn.click();
      }
    },
  };
