  // ============================================================================
  // 5. GM_cookie 读写桥 & 匿名网络请求桥 (兼容 Tampermonkey 5+ & ScriptCat)
  // ============================================================================
  const CookieBridge = {
    isSupported() {
      return Boolean(
        (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.list === 'function') ||
        (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.list === 'function')
      );
    },

    list(details) {
      return new Promise((resolve, reject) => {
        if (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.list === 'function') {
          GM.cookie.list(details).then(resolve).catch(reject);
          return;
        }
        if (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.list === 'function') {
          GM_cookie.list(details, (cookies, err) => {
            if (err) reject(new Error(String(err)));
            else resolve(cookies || []);
          });
          return;
        }
        reject(new Error('当前油猴管理器不支持 GM_cookie API，请使用 Tampermonkey 5.0+ 或 ScriptCat'));
      });
    },

    set(details) {
      return new Promise((resolve, reject) => {
        if (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.set === 'function') {
          GM.cookie.set(details).then(resolve).catch(reject);
          return;
        }
        if (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.set === 'function') {
          GM_cookie.set(details, (err) => {
            if (err) reject(new Error(String(err)));
            else resolve();
          });
          return;
        }
        reject(new Error('当前油猴管理器不支持 GM_cookie API'));
      });
    },

    remove(details) {
      return new Promise((resolve, reject) => {
        if (typeof GM !== 'undefined' && GM && GM.cookie && typeof GM.cookie.delete === 'function') {
          GM.cookie.delete(details).then(resolve).catch(reject);
          return;
        }
        if (typeof GM_cookie !== 'undefined' && GM_cookie && typeof GM_cookie.delete === 'function') {
          GM_cookie.delete(details, (err) => {
            if (err) reject(new Error(String(err)));
            else resolve();
          });
          return;
        }
        reject(new Error('当前油猴管理器不支持 GM_cookie API'));
      });
    },

    async readCurrentAuthCookies() {
      const cookies = (await this.list({ domain: 'bilibili.com' })).filter((c) => AUTH_COOKIE_NAMES.includes(c.name));
      const map = {};
      const meta = {};
      for (const c of cookies) {
        // 优先选用 .bilibili.com 根域 Cookie，避免子域残留覆盖
        const isRootDomain = c.domain === '.bilibili.com' || c.domain === 'bilibili.com';
        if (!map[c.name] || isRootDomain) {
          map[c.name] = c.value;
          meta[c.name] = {
            domain: c.domain || '.bilibili.com',
            path: c.path || '/',
            secure: Boolean(c.secure),
            httpOnly: Boolean(c.httpOnly),
            expirationDate: c.expirationDate || Math.floor(Date.now() / 1000) + 180 * 86400,
          };
        }
      }
      return { cookies: map, meta, snapshot: cookies };
    },

    async clearAllAuthCookies() {
      const existing = await this.list({ domain: 'bilibili.com' });
      const targets = existing.filter((c) => AUTH_COOKIE_NAMES.includes(c.name));
      for (const c of targets) {
        const cleanDomain = (c.domain || 'www.bilibili.com').replace(/^\./, '');
        const url = `https://${cleanDomain}${c.path || '/'}`;
        try {
          await this.remove({ url, name: c.name });
        } catch {
          try {
            await this.remove({ name: c.name });
          } catch {
            // ignore individual deletion failure
          }
        }
      }
      // 同步清理非 HttpOnly 残留
      for (const name of AUTH_COOKIE_NAMES) {
        if (name === 'SESSDATA') continue;
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=.bilibili.com`;
      }

      const remaining = await this.list({ domain: 'bilibili.com' });
      if (remaining.some((c) => AUTH_COOKIE_NAMES.includes(c.name))) {
        throw new Error('未能清除旧登录凭证，请检查油猴 Cookie 权限');
      }
    },

    async restoreAuthCookies(snapshot) {
      // 回滚时保留同名 Cookie 的主机、路径、有效期，不能只写根域的合并值。
      const matches = (list) => list.length === snapshot.length && snapshot.every((old) =>
        list.some((c) => c.name === old.name && c.value === old.value &&
          c.domain === old.domain && c.path === old.path));
      if (matches((await this.readCurrentAuthCookies()).snapshot)) return;
      await this.clearAllAuthCookies();
      for (const c of snapshot) {
        const domain = c.domain || '.bilibili.com';
        const path = c.path || '/';
        const details = {
          url: 'https://' + domain.replace(/^\./, '') + path,
          name: c.name, value: c.value, path, secure: Boolean(c.secure), httpOnly: Boolean(c.httpOnly),
        };
        const hostOnly = c.hostOnly ?? !domain.startsWith('.');
        if (!hostOnly) details.domain = domain;
        if (!c.session && c.expirationDate) details.expirationDate = c.expirationDate;
        if (c.sameSite) details.sameSite = c.sameSite;
        // 即使某一项恢复失败，也继续恢复其余凭证，最后统一核对。
        try { await this.set(details); } catch {}
      }
      if (!matches((await this.readCurrentAuthCookies()).snapshot)) {
        throw new Error('原登录凭证未完整恢复');
      }
    },

    async writeAuthCookies(cookieMap, metaMap = {}) {
      // 先清除同名旧 Cookie，防止主机限定 Cookie 与 .bilibili.com 冲突
      await this.clearAllAuthCookies();
      const defaultExp = Math.floor(Date.now() / 1000) + 180 * 86400;

      for (const name of AUTH_COOKIE_NAMES) {
        const value = cookieMap[name];
        if (!value) continue;
        const m = metaMap[name] || {};
        const exp =
          m.expirationDate && m.expirationDate > Date.now() / 1000 + 3600
            ? Math.floor(m.expirationDate)
            : defaultExp;

        const details = {
          url: 'https://www.bilibili.com/',
          name,
          value: String(value),
          domain: '.bilibili.com',
          path: '/',
          secure: name === 'SESSDATA' ? Boolean(m.secure ?? true) : Boolean(m.secure ?? false),
          httpOnly: name === 'SESSDATA',
          expirationDate: exp,
        };
        await this.set(details);
      }
      const { cookies } = await this.readCurrentAuthCookies();
      if (AUTH_COOKIE_NAMES.some((name) => cookieMap[name] && cookies[name] !== String(cookieMap[name]))) {
        throw new Error('登录凭证写入不完整');
      }
    },
  };

  function gmRequest({ url, method = 'GET', anonymous = true, cookie = '', headers = {} }) {
    return new Promise((resolve, reject) => {
      const opts = {
        method,
        url,
        anonymous,
        headers: Object.assign(
          {
            Referer: 'https://www.bilibili.com/',
            Accept: 'application/json, text/plain, */*',
          },
          headers
        ),
        onload(res) {
          resolve(res);
        },
        onerror(err) {
          reject(new Error(err?.error || '网络请求失败'));
        },
        ontimeout() {
          reject(new Error('网络请求超时'));
        },
        timeout: 15000,
      };
      if (cookie) {
        opts.cookie = cookie;
      }
      GM_xmlhttpRequest(opts);
    });
  }

  function parseNavResponse(json) {
    const d = json?.data;
    if (json?.code === -101 || (json?.code === 0 && d?.isLogin === false)) {
      return { isLogin: false, status: 'expired' };
    }
    if (json?.code !== 0 || !d?.isLogin || !d.mid) {
      return { isLogin: false, status: 'unknown' };
    }
    return {
      isLogin: true,
      status: 'valid',
      uid: String(d.mid),
      uname: d.uname || `UID_${d.mid}`,
      face: (d.face || '').replace(/^http:/, 'https:'),
      level: d.level_info?.current_level ?? 0,
      vipStatus: Number(d.vipStatus || 0),
      vipLabel: d.vip?.label?.text || (d.vipStatus ? '大会员' : ''),
      money: typeof d.money === 'number' ? d.money : null,
    };
  }

  async function fetchNavWithCookies(cookieMap) {
    if (!cookieMap?.SESSDATA) return { isLogin: false, status: 'unknown' };
    const cookie = CookieParser.buildCookieHeader(cookieMap);
    // 不同脚本管理器支持的 Cookie 参数不同。两次都明确未登录才判为过期。
    let expired = true;
    for (const options of [{ cookie }, { headers: { Cookie: cookie } }]) {
      const res = await gmRequest({ url: 'https://api.bilibili.com/x/web-interface/nav', ...options });
      let nav;
      try {
        if (res.status && (res.status < 200 || res.status >= 300)) throw new Error('接口异常');
        nav = parseNavResponse(JSON.parse(res.responseText));
      } catch {
        nav = { isLogin: false, status: 'unknown' };
      }
      if (nav.isLogin) return nav;
      if (nav.status !== 'expired') expired = false;
    }
    return { isLogin: false, status: expired ? 'expired' : 'unknown' };
  }

  async function fetchCurrentSessionNav() {
    try {
      const resp = await fetch('https://api.bilibili.com/x/web-interface/nav', {
        credentials: 'include',
        cache: 'no-store',
        signal: globalThis.AbortSignal?.timeout?.(15000),
      });
      if (resp.ok === false) throw new Error('接口异常');
      return parseNavResponse(await resp.json());
    } catch {
      return { isLogin: false, status: 'unknown' };
    }
  }

  function verifiedUid(nav, cookies) {
    if (!nav.isLogin || !nav.uid) {
      throw new Error(nav.status === 'expired' ? '登录态已失效，请重新扫码' : '暂时无法核验账号，请稍后重试');
    }
    if (cookies.DedeUserID && String(cookies.DedeUserID) !== nav.uid) {
      throw new Error('账号 UID 与登录凭证不一致，已取消操作');
    }
    return nav.uid;
  }
