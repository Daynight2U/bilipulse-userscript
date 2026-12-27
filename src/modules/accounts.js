  // ============================================================================
  // 6. 多账号管理核心引擎 (无感秒切 + 扫码添加永不互踢 + 防误退保护)
  // ============================================================================
  const AccountManager = {
    currentNav: null,
    qrPollTimer: null,
    qrSession: null,
    changingSession: false,
    onStateChange: null,

    emitChange() {
      if (typeof this.onStateChange === 'function') {
        this.onStateChange();
      }
    },

    // 共享标记也用于废弃切号前已发出、切号后才返回的请求。
    sessionVersion() {
      const change = GM_getValue(STORAGE_KEYS.SESSION_CHANGE, null);
      return this.changingSession || change?.until > Date.now() ? null : (change?.id || '');
    },

    async init() {
      const version = this.sessionVersion();
      if (version === null) return;
      const nav = await fetchCurrentSessionNav();
      if (this.sessionVersion() !== version) return;
      this.currentNav = nav;
      if (nav.isLogin) {
        if (Store.getSettings().autoCaptureAccount && CookieBridge.isSupported()) {
          await this.captureCurrentAccount({ silent: true, navData: nav });
        } else {
          Store.setActiveUid(nav.uid);
        }
      } else if (nav.status === 'expired') {
        Store.setActiveUid('');
      }
      this.emitChange();
    },

    upsertAccount(accountData) {
      const accounts = Store.getAccounts();
      const uid = String(accountData.uid);
      const idx = accounts.findIndex((a) => String(a.uid) === uid);
      const now = Date.now();
      if (idx >= 0) {
        const prev = accounts[idx];
        const renewed = accountData.cookies?.SESSDATA && prev.cookies?.SESSDATA !== accountData.cookies.SESSDATA;
        accounts[idx] = {
          ...prev,
          ...accountData,
          uid,
          alias: accountData.alias !== undefined ? accountData.alias : (prev.alias || ''),
          cookies: renewed ? accountData.cookies : { ...prev.cookies, ...accountData.cookies },
          refreshToken: accountData.refreshToken ?? (renewed ? '' : prev.refreshToken),
          cookieMeta: accountData.cookieMeta ?? (renewed ? {} : prev.cookieMeta),
          updatedAt: now,
          status: accountData.status || 'valid',
        };
      } else {
        accounts.push({
          uid,
          uname: accountData.uname || `UID_${uid}`,
          alias: accountData.alias || '',
          face: accountData.face || '',
          level: accountData.level ?? 0,
          vipStatus: accountData.vipStatus ?? 0,
          vipLabel: accountData.vipLabel || '',
          money: accountData.money ?? null,
          cookies: accountData.cookies || {},
          cookieMeta: accountData.cookieMeta || {},
          refreshToken: accountData.refreshToken || '',
          addedAt: now,
          updatedAt: now,
          status: accountData.status || 'valid',
        });
      }
      Store.saveAccounts(accounts);
      this.emitChange();
      return accounts;
    },

    // Cookie 跨子域共享，而 localStorage 按来源隔离，不能把其他子域留下的旧令牌存到新账号。
    readRefreshToken(uid, token) {
      if (!token) return undefined;
      const belongsToOther = Store.getAccounts().some((a) => String(a.uid) !== uid && a.refreshToken === token);
      return belongsToOther ? undefined : token;
    },

    async captureCurrentAccount({ silent = false, navData = null } = {}) {
      if (!CookieBridge.isSupported()) {
        if (!silent) UIManager.toast('需要 Tampermonkey 5.0+ 或 ScriptCat 以支持读写 HttpOnly Cookie', 'warn');
        return null;
      }
      try {
        const version = this.sessionVersion();
        if (version === null) throw new Error('正在切换账号，请稍后再试');
        const [{ cookies, meta }, nav] = await Promise.all([
          CookieBridge.readCurrentAuthCookies(),
          navData ? Promise.resolve(navData) : fetchCurrentSessionNav(),
        ]);
        if (this.sessionVersion() !== version) throw new Error('登录状态已变化，请重新保存');
        if (!cookies.SESSDATA) {
          if (!silent) UIManager.toast('当前未检测到有效登录态（缺少 SESSDATA）', 'warn');
          return null;
        }
        const uid = verifiedUid(nav, cookies);
        if (!cookies.DedeUserID) throw new Error('缺少 DedeUserID，未覆盖账号库');
        let refreshToken;
        try {
          refreshToken = this.readRefreshToken(uid, localStorage.getItem('ac_time_value'));
        } catch {
          // ignore
        }
        this.upsertAccount({
          uid,
          uname: nav.uname || `UID_${uid}`,
          face: nav.face || '',
          level: nav.level ?? 0,
          vipStatus: nav.vipStatus ?? 0,
          vipLabel: nav.vipLabel || '',
          money: nav.money ?? null,
          cookies,
          cookieMeta: meta,
          refreshToken,
        });
        Store.setActiveUid(uid);
        this.currentNav = nav;
        if (!silent) {
          UIManager.toast(`已保存账号：${nav.uname || uid}`, 'success');
        }
        return uid;
      } catch (err) {
        if (!silent) UIManager.toast(`保存账号失败：${err.message}`, 'error');
        return null;
      }
    },

    async switchTo(uid, modeOverride = null) {
      const target = Store.getAccounts().find((a) => String(a.uid) === String(uid));
      if (!target?.cookies?.SESSDATA ||
          (target.cookies.DedeUserID && String(target.cookies.DedeUserID) !== String(uid))) {
        UIManager.toast('该账号凭证不完整或 UID 不符，请重新扫码添加', 'error');
        return false;
      }
      return this.changeSession(target, modeOverride || Store.getSettings().switchMode);
    },

    async changeSession(target, mode) {
      if (!CookieBridge.isSupported()) {
        UIManager.toast('当前油猴不支持 GM_cookie，无法切换登录状态', 'error');
        return false;
      }
      const busy = () => {
        UIManager.toast('正在切换账号，请稍后再试', 'warn');
        return false;
      };
      if (this.sessionVersion() === null) return busy();
      this.changingSession = true;
      const run = async () => {
        // Web Locks 负责同源标签页。GM 标记覆盖其他 B 站子域，并允许异常退出后超时恢复。
        const key = STORAGE_KEYS.SESSION_CHANGE;
        if (GM_getValue(key, null)?.until > Date.now()) return busy();
        const id = Date.now() + '-' + Math.random();
        GM_setValue(key, { id, until: Date.now() + 60000 });
        const ownsChange = () => GM_getValue(key, null)?.id === id;
        try {
          return await this.applySession(target, mode, ownsChange);
        } finally {
          if (ownsChange()) GM_setValue(key, { id, until: 0 });
        }
      };
      try {
        const locks = globalThis.navigator?.locks;
        if (locks?.request) {
          return await locks.request('bilipulse-session', { ifAvailable: true }, (lock) => lock ? run() : busy());
        }
        return await run();
      } catch (err) {
        UIManager.toast(`登录状态更新失败：${err.message}`, 'error');
        return false;
      } finally {
        this.changingSession = false;
      }
    },

    async applySession(target, mode, ownsChange) {
      const previous = await CookieBridge.readCurrentAuthCookies();
      const oldUid = Store.getActiveUid();
      const oldToken = localStorage.getItem('ac_time_value');
      const setToken = (value) => {
        if (value == null) localStorage.removeItem('ac_time_value');
        else localStorage.setItem('ac_time_value', value);
      };
      if (!ownsChange()) throw new Error('其他标签页正在切换账号');
      if (previous.cookies.SESSDATA && previous.cookies.DedeUserID === oldUid && oldUid !== target?.uid) {
        const accounts = Store.getAccounts();
        const current = accounts.find((a) => String(a.uid) === oldUid);
        if (current) {
          current.cookies = previous.cookies;
          current.cookieMeta = previous.meta;
          const token = this.readRefreshToken(oldUid, oldToken);
          if (token) current.refreshToken = token;
          current.updatedAt = Date.now();
          Store.saveAccounts(accounts);
        }
      }

      let nav = { isLogin: false };
      try {
        if (target) {
          await CookieBridge.writeAuthCookies(target.cookies, target.cookieMeta || {});
          nav = await fetchCurrentSessionNav();
          if (verifiedUid(nav, target.cookies) !== String(target.uid)) {
            throw new Error('当前登录身份与目标账号不符');
          }
        } else {
          await CookieBridge.clearAllAuthCookies();
        }
        if (!ownsChange()) throw new Error('其他标签页已更改登录状态');
        setToken(target?.refreshToken || null);
        Store.setActiveUid(target?.uid || '');
        GM_setValue(STORAGE_KEYS.SWITCH_EVENT, {
          uid: String(target?.uid || ''),
          uname: target?.alias || nav.uname || '',
          face: nav.face || '',
          ts: Date.now(),
        });
      } catch (err) {
        try {
          if (!ownsChange()) throw new Error('登录状态已变化');
          await CookieBridge.restoreAuthCookies(previous.snapshot);
          if (localStorage.getItem('ac_time_value') !== oldToken) setToken(oldToken);
          if (Store.getActiveUid() !== oldUid) Store.setActiveUid(oldUid);
        } catch {
          if (ownsChange()) {
            this.currentNav = null;
            Store.setActiveUid('');
            this.emitChange();
          }
          UIManager.toast('无法确认已恢复原登录状态，请刷新并核对当前账号', 'error');
          return false;
        }
        if (nav.status === 'expired') this.saveVerificationResults([[target, nav]]);
        UIManager.toast(`切换失败，已保留原登录状态：${err.message}`, 'error');
        return false;
      }

      this.currentNav = nav;
      if (!target) {
        this.emitChange();
        UIManager.toast('已清除本地登录凭证，未调用服务端退出接口', 'success');
        setTimeout(() => window.location.reload(), 450);
        return true;
      }
      this.saveVerificationResults([[target, nav]]);
      const name = target.alias || nav.uname;
      if (mode === 'reload') {
        PlayerEngine.saveResumeState();
        UIManager.toast(`已切换至「${name}」，正在刷新续播...`, 'info');
        setTimeout(() => window.location.reload(), 120);
      } else {
        this.syncBilibiliHeaderDom(nav);
        UIManager.toast(`⚡ 已无感切换至「${name}」（视频未中断）`, 'success');
        PlayerEngine.showOsd(`👥 已切至 ${name}`);
      }
      return true;
    },

    syncBilibiliHeaderDom(nav) {
      if (!nav || !nav.face) return;
      try {
        const avatarSelectors = [
          '.header-avatar-wrap img',
          '.bili-header .v-img.bili-avatar-img img',
          '.header-entry-avatar img',
          '.mini-avatar--small img',
          '.bili-avatar-img',
        ];
        document.querySelectorAll(avatarSelectors.join(',')).forEach((img) => {
          if (img.tagName === 'IMG') {
            img.src = nav.face;
            if (img.srcset) img.srcset = '';
          }
        });
        document.querySelectorAll('.bili-header .nickname-item, .avatar-panel-popover .nickname-item').forEach((el) => {
          el.textContent = nav.uname;
        });
      } catch {
        // ignore DOM sync errors
      }
    },

    async clearLocalSessionOnly() {
      if (CookieBridge.isSupported()) await this.captureCurrentAccount({ silent: true });
      return this.changeSession(null);
    },

    saveVerificationResults(results) {
      // 网络请求期间列表可能已被本页或其他标签页修改。只合并仍属于同一会话的校验字段。
      const accounts = Store.getAccounts();
      const counts = { valid: 0, expired: 0, unknown: 0, skipped: 0 };
      for (const [original, nav] of results) {
        const acc = accounts.find((a) => String(a.uid) === String(original.uid));
        if (!acc || AUTH_COOKIE_NAMES.some((name) => acc.cookies?.[name] !== original.cookies?.[name])) {
          counts.skipped++;
          continue;
        }
        if (nav.isLogin && nav.uid === String(acc.uid)) {
          acc.uname = nav.uname || acc.uname;
          acc.face = nav.face || acc.face;
          acc.level = nav.level ?? acc.level;
          acc.vipStatus = nav.vipStatus ?? acc.vipStatus;
          acc.vipLabel = nav.vipLabel || '';
          acc.money = nav.money ?? acc.money;
          acc.status = 'valid';
          acc.updatedAt = Date.now();
        } else {
          acc.status = nav.status === 'expired' ? 'expired' : 'unknown';
        }
        counts[acc.status]++;
      }
      if (results.length > counts.skipped) Store.saveAccounts(accounts);
      this.emitChange();
      return counts;
    },

    async verifyAllAccounts() {
      const accounts = Store.getAccounts();
      if (accounts.length === 0) {
        UIManager.toast('账号库为空，请先保存当前号或扫码添加', 'info');
        return;
      }
      UIManager.toast(`正在检测 ${accounts.length} 个账号登录态...`, 'info');
      const results = [];
      for (const acc of accounts) {
        try {
          results.push([acc, await fetchNavWithCookies(acc.cookies)]);
        } catch {
          results.push([acc, { status: 'unknown' }]);
        }
      }
      const { valid, expired, unknown, skipped } = this.saveVerificationResults(results);
      const summary = [`${valid} 个有效`, expired && `${expired} 个过期`, unknown && `${unknown} 个无法验证`,
        skipped && `${skipped} 个已变更，跳过`].filter(Boolean).join('，');
      UIManager.toast(`校验完成：${summary}`, expired || unknown ? 'warn' : 'success');
    },

    async importManualCookie(cookieStr, alias = '') {
      const parsed = CookieParser.parseManualCookieString(cookieStr);
      if (!parsed.SESSDATA) {
        UIManager.toast('未识别到 SESSDATA，请检查粘贴的 Cookie 格式', 'error');
        return false;
      }
      UIManager.toast('正在验证导入的 Cookie...', 'info');
      let nav, uid;
      try {
        nav = await fetchNavWithCookies(parsed);
        uid = verifiedUid(nav, parsed);
      } catch (err) {
        UIManager.toast(`导入失败：${err.message}`, 'error');
        return false;
      }
      parsed.DedeUserID = uid;
      this.upsertAccount({
        uid,
        uname: nav.uname || `UID_${uid}`,
        alias: alias.trim() || undefined,
        face: nav.face || '',
        level: nav.level ?? 0,
        vipStatus: nav.vipStatus ?? 0,
        vipLabel: nav.vipLabel || '',
        money: nav.money ?? null,
        cookies: parsed,
        status: 'valid',
      });
      UIManager.toast(`导入成功：${alias.trim() || nav.uname || uid}`, 'success');
      return true;
    },

    updateAlias(uid, alias) {
      const accounts = Store.getAccounts();
      const target = accounts.find((a) => String(a.uid) === String(uid));
      if (!target) return;
      target.alias = String(alias || '').trim();
      Store.saveAccounts(accounts);
      this.emitChange();
    },

    deleteAccount(uid) {
      const accounts = Store.getAccounts().filter((a) => String(a.uid) !== String(uid));
      Store.saveAccounts(accounts);
      this.emitChange();
    },

    stopQrLogin() {
      this.qrSession = null;
      if (this.qrPollTimer) {
        clearTimeout(this.qrPollTimer);
        this.qrPollTimer = null;
      }
    },

    async startQrLogin({ onQrReady, onStatus, onSuccess, onError }) {
      this.stopQrLogin();
      const session = {};
      this.qrSession = session;
      const isCurrent = () => this.qrSession === session;
      onStatus('正在向 B 站申请安全登录二维码...', 'loading');

      try {
        const res = await gmRequest({
          url: 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate',
          anonymous: true,
        });
        if (!isCurrent()) return;
        const json = JSON.parse(res.responseText);
        if (!json || json.code !== 0 || !json.data?.url || !json.data?.qrcode_key) {
          throw new Error(json?.message || '获取二维码失败');
        }
        const { url: qrUrl, qrcode_key: qrKey } = json.data;
        const expireAt = Date.now() + 175 * 1000;
        onQrReady(qrUrl, expireAt);
        onStatus('请使用手机 B 站 App 扫码（完全不影响当前已登录账号）', 'waiting');

        const poll = async () => {
          if (!isCurrent()) return;
          let confirmed = false;
          try {
            const pRes = await gmRequest({
              url: `https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(qrKey)}`,
              anonymous: true,
            });
            const pJson = JSON.parse(pRes.responseText);
            const data = pJson?.data || {};
            const code = data.code;

            if (!isCurrent()) return;

            if (code === 0) {
              confirmed = true;
              onStatus('扫码确认成功，正在提取安全凭证并拉取账号信息...', 'loading');
              // 双通道提取 Cookie：优先 Set-Cookie 原始值，再从 data.url 补全
              const fromHeaders = CookieParser.parseSetCookieHeaders(pRes.responseHeaders);
              const fromUrl = CookieParser.parsePollUrlCookies(data.url);
              const mergedCookies = { ...fromUrl, ...fromHeaders };

              if (!mergedCookies.SESSDATA) {
                throw new Error('扫码成功但未能提取到 SESSDATA，请检查油猴权限设置');
              }

              const nav = await fetchNavWithCookies(mergedCookies);
              if (!isCurrent()) return;
              const uid = verifiedUid(nav, mergedCookies);
              mergedCookies.DedeUserID = uid;

              this.upsertAccount({
                uid,
                uname: nav.uname || `UID_${uid}`,
                face: nav.face || '',
                level: nav.level ?? 0,
                vipStatus: nav.vipStatus ?? 0,
                vipLabel: nav.vipLabel || '',
                money: nav.money ?? null,
                cookies: mergedCookies,
                refreshToken: data.refresh_token || '',
              });

              this.stopQrLogin();
              onStatus(`添加成功！已将「${nav.uname || uid}」加入多账号库`, 'success');
              onSuccess({ uid, uname: nav.uname || uid, face: nav.face || '' });
              return;
            }

            if (code === 86038 || Date.now() > expireAt) {
              this.stopQrLogin();
              onStatus('二维码已过期，请点击刷新重新生成', 'expired');
              return;
            }
            if (code === 86090) {
              onStatus('📱 已扫码！请在手机上点击「确认登录」', 'scanned');
            }
          } catch (err) {
            if (!isCurrent()) return;
            if (confirmed || Date.now() > expireAt) {
              this.stopQrLogin();
              onError(confirmed ? err.message : '二维码已超时，请点击刷新重新生成');
              return;
            }
            onStatus(`轮询波动，正在重试：${err.message}`, 'warn');
          }

          if (isCurrent()) {
            this.qrPollTimer = setTimeout(poll, 2000);
          }
        };

        this.qrPollTimer = setTimeout(poll, 1800);
      } catch (err) {
        if (!isCurrent()) return;
        this.stopQrLogin();
        onError(err.message || '生成二维码失败');
      }
    },

    installNativeLogoutGuard() {
      document.addEventListener(
        'click',
        (e) => {
          const settings = Store.getSettings();
          if (!settings.protectNativeLogout) return;
          const target = e.target;
          if (!target || typeof target.closest !== 'function') return;
          // 忽略来自 BiliPulse 自身 Shadow DOM 内部的点击
          if (target.closest('#bilipulse-host')) return;

          const logoutEl = target.closest(
            '.logout-item, [class*="logout-item"], .bili-header .links-item'
          );
          const text = (logoutEl?.textContent || target.textContent || '').trim();
          const looksLikeLogout =
            (logoutEl && /退出登录|退出账号/.test(text)) ||
            (text === '退出登录' && Boolean(target.closest('.bili-header, .v-popover-content, .header-entry-mini')));

          if (!looksLikeLogout) return;
          if (target.dataset?.bpAllowLogout === '1' || logoutEl?.dataset?.bpAllowLogout === '1') {
            return;
          }

          e.preventDefault();
          e.stopImmediatePropagation();
          UIManager.openLogoutGuardModal(logoutEl || target);
        },
        true
      );
    },
  };
