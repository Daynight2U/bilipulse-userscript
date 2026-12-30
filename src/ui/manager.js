  const UIManager = {
    host: null,
    shadow: null,
    drawerOpen: false,
    activeTab: 'accounts', // 'accounts' | 'speed' | 'download' | 'beauty' | 'more'
    moreSubTab: 'lab', // 'lab' | 'settings' | 'discover'
    qrViewOpen: false,
    manualImportOpen: false,
    editingAliasUid: null,
    osdTimer: null,

    init() {
      if (document.getElementById('bilipulse-host')) return;

      this.host = document.createElement('div');
      this.host.id = 'bilipulse-host';
      this.host.style.cssText = 'all: initial; position: fixed; z-index: 2147483640; top: 0; left: 0; pointer-events: none;';
      document.documentElement.appendChild(this.host);

      this.shadow = this.host.attachShadow({ mode: 'open' });
      this.renderShell();
      this.bindGlobalUiEvents();
      this.restorePillPosition();
      this.refreshAll();

      // 兼容真正全屏模式：进入全屏时自动将 Shadow DOM 宿主挂载到全屏顶层容器内
      const syncFullscreenMount = () => {
        const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
        const targetParent = fsEl || document.documentElement;
        if (this.host && this.host.parentNode !== targetParent) {
          targetParent.appendChild(this.host);
        }
        this.syncPillVisibility();
      };
      syncFullscreenMount();
      document.addEventListener('fullscreenchange', syncFullscreenMount);
      document.addEventListener('webkitfullscreenchange', syncFullscreenMount);

      // 注册油猴扩展菜单入口
      if (typeof GM_registerMenuCommand === 'function') {
        GM_registerMenuCommand('🚀 打开 BiliPulse 控制面板 (Alt+B)', () => this.openDrawerTab('accounts'));
        GM_registerMenuCommand('🧭 破茧探索', () => {
          this.moreSubTab = 'discover';
          this.openDrawerTab('more');
        });
        GM_registerMenuCommand('👥 快速切换账号 (Alt+Q)', () => this.openDrawerTab('accounts'));
        GM_registerMenuCommand('⬇️ 下载当前音视频 (Alt+D)', () => this.openDrawerTab('download'));
        GM_registerMenuCommand('✨ 圆角毛玻璃美化包', () => this.openDrawerTab('beauty'));
        GM_registerMenuCommand('⚡ 自定义倍速面板', () => this.openDrawerTab('speed'));
        GM_registerMenuCommand('🎨 快速开关圆角毛玻璃', () => {
          const s = Store.getSettings();
          Store.saveSettings({ glassEnabled: !s.glassEnabled });
          ThemePack.apply();
          this.refreshAll();
          this.toast(s.glassEnabled ? '已关闭圆角毛玻璃美化' : '✨ 已开启圆角毛玻璃美化', 'info');
        });
        GM_registerMenuCommand('👁️ 显示/隐藏悬浮胶囊', () => {
          const s = Store.getSettings();
          Store.saveSettings({ pillHidden: !s.pillHidden });
          this.refreshAll();
        });
        GM_registerMenuCommand('⭐ GitHub 点 Star / 反馈建议', () => {
          window.open(PROJECT_URL, '_blank', 'noopener');
        });
      }
    },

    syncPanelTheme() {
      if (!this.host) return;
      const s = Store.getSettings();
      const radius = s.glassEnabled ? Math.max(10, Math.min(24, Number(s.glassRadius) || 14)) : 14;
      const blur = s.glassEnabled ? Math.max(10, Math.min(30, Number(s.glassBlur) || 20)) : 20;
      const useLightPill = s.glassEnabled && !ThemePack.isDarkActive(s);
      this.host.style.setProperty('--bp-panel-r', `${radius}px`);
      this.host.style.setProperty('--bp-panel-blur', `${blur}px`);
      this.shadow?.getElementById('bp-pill')?.classList.toggle('light', useLightPill);
    },

    getStyles() {
      return UI_STYLES;
    },

    renderShell() {
      this.shadow.innerHTML = `
        <style>${this.getStyles()}</style>
        <div class="bp-toast-stack" id="bp-toasts"></div>
        <div class="bp-osd" id="bp-osd"></div>

        <div class="bp-pill" id="bp-pill" title="点击打开 BiliPulse (Alt+B) · 可拖动位置">
          <div class="bp-pill-avatar" id="bp-pill-avatar">B</div>
          <div class="bp-pill-meta">
            <span class="bp-pill-speed" id="bp-pill-speed">1.0x</span>
            <span class="bp-pill-count" id="bp-pill-count">多号</span>
          </div>
        </div>

        <div class="bp-drawer" id="bp-drawer">
          <div class="bp-header">
            <div class="bp-brand">
              <span class="bp-brand-dot"></span>
              <span>${APP_NAME}</span>
              <span class="bp-brand-ver">Pro</span>
            </div>
            <div>
              <button class="bp-icon-btn" id="bp-btn-close" title="关闭面板 (Alt+B)">✕</button>
            </div>
          </div>
          <div class="bp-tabs" id="bp-tabs">
            <button class="bp-tab active" data-tab="accounts">👥 多号</button>
            <button class="bp-tab" data-tab="speed">⚡ 倍速</button>
            <button class="bp-tab" data-tab="download">⬇️ 下载</button>
            <button class="bp-tab" data-tab="beauty">✨ 美化</button>
            <button class="bp-tab" data-tab="more">🎬 更多</button>
          </div>
          <div class="bp-body" id="bp-body"></div>
        </div>

        <div class="bp-modal-backdrop" id="bp-logout-modal">
          <div class="bp-modal">
            <h3>🛡️ 已拦截官方「退出登录」</h3>
            <p>
              点击 B 站原生「退出登录」会向服务器注销当前账号的 <b>SESSDATA</b>，导致该账号在多账号库中失效！<br/>
              如果你想切换账号或添加新号，推荐使用下方无损方式：
            </p>
            <div class="bp-btn-group" style="flex-direction: column;">
              <button class="bp-btn bp-btn-primary" id="bp-guard-open-switcher">👥 打开 BiliPulse 无感切换 / 扫码添号（推荐）</button>
              <button class="bp-btn bp-btn-blue" id="bp-guard-local-clear">🧹 仅清除本地 Cookie 去登新号（原号不掉线）</button>
              <button class="bp-btn bp-btn-danger" id="bp-guard-force-logout">仍然执行官方彻底退出</button>
              <button class="bp-btn" id="bp-guard-cancel">取消</button>
            </div>
          </div>
        </div>
      `;
    },

    bindGlobalUiEvents() {
      const pill = this.shadow.getElementById('bp-pill');
      const closeBtn = this.shadow.getElementById('bp-btn-close');
      const tabs = this.shadow.getElementById('bp-tabs');

      // 支持拖动悬浮胶囊，区分拖动与点击
      let dragging = false;
      let moved = false;
      let startX = 0;
      let startY = 0;
      let origRight = 16;
      let origBottom = 92;

      pill.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        dragging = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        const rect = pill.getBoundingClientRect();
        origRight = window.innerWidth - rect.right;
        origBottom = window.innerHeight - rect.bottom;
        pill.setPointerCapture(e.pointerId);
      });

      pill.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
        if (!moved) return;
        const newRight = Math.max(8, Math.min(window.innerWidth - 90, origRight - dx));
        const newBottom = Math.max(12, Math.min(window.innerHeight - 50, origBottom - dy));
        pill.style.right = `${newRight}px`;
        pill.style.bottom = `${newBottom}px`;
      });

      pill.addEventListener('pointerup', () => {
        if (!dragging) return;
        dragging = false;
        if (moved) {
          Store.saveUiPos({
            right: parseFloat(pill.style.right) || 16,
            bottom: parseFloat(pill.style.bottom) || 92,
          });
        } else {
          this.toggleDrawer();
        }
      });

      closeBtn.addEventListener('click', () => this.closeDrawer());

      tabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.bp-tab');
        if (!btn) return;
        const tab = btn.dataset.tab;
        if (tab) {
          if (this.activeTab === 'accounts' && tab !== 'accounts') {
            AccountManager.stopQrLogin();
            this.qrViewOpen = false;
          }
          this.activeTab = tab;
          this.renderActiveTab();
        }
      });

      // 点击页面空白处可关闭抽屉（扫码中不误关）
      document.addEventListener('mousedown', (e) => {
        if (!this.drawerOpen || this.qrViewOpen) return;
        if (e.target === this.host || e.composedPath().includes(this.host)) return;
        this.closeDrawer();
      });
    },

    restorePillPosition() {
      const pos = Store.getUiPos();
      const pill = this.shadow.getElementById('bp-pill');
      if (pos && pill) {
        pill.style.right = `${Math.max(8, Math.min(window.innerWidth - 90, pos.right))}px`;
        pill.style.bottom = `${Math.max(12, Math.min(window.innerHeight - 50, pos.bottom))}px`;
      }
    },

    toggleDrawer() {
      if (this.drawerOpen) this.closeDrawer();
      else this.openDrawerTab(this.activeTab);
    },

    openDrawerTab(tab = 'accounts') {
      if (tab !== 'accounts' && this.qrViewOpen) {
        AccountManager.stopQrLogin();
        this.qrViewOpen = false;
      }
      this.activeTab = tab;
      const opening = !this.drawerOpen;
      this.drawerOpen = true;
      this.shadow.getElementById('bp-drawer').classList.add('open');
      const stats = opening ? Discovery.record('opens') : null;
      this.renderActiveTab();
      if (stats?.days >= 3 && !document.fullscreenElement && document.visibilityState === 'visible'
          && !GM_getValue('bp_star_prompt_seen', false)) {
        this.showStarPrompt();
      }
    },

    showStarPrompt() {
      const dialog = document.createElement('dialog');
      dialog.style.cssText = 'pointer-events:auto;background:#192237;color:white;border:1px solid #44506a;border-radius:16px;padding:22px;max-width:min(320px,80vw);font:14px/1.7 system-ui';
      dialog.setAttribute('aria-label', '支持 BiliPulse');
      dialog.innerHTML = `
        <strong style="font-size:17px">喜欢 BiliPulse 吗？</strong>
        <p>如果它帮到了你，欢迎去 GitHub 点一颗 Star。这个提示只出现一次。</p>
        <button class="bp-btn" autofocus>不用了</button>
        <a class="bp-btn" style="background:#036998;text-decoration:none" href="${PROJECT_URL}" target="_blank" rel="noopener noreferrer">去 GitHub ⭐</a>`;
      dialog.querySelectorAll('button,a').forEach(el => el.onclick = () => dialog.close());
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      this.shadow.appendChild(dialog);
      dialog.showModal();
      GM_setValue('bp_star_prompt_seen', true);
    },

    closeDrawer() {
      this.drawerOpen = false;
      AccountManager.stopQrLogin();
      this.qrViewOpen = false;
      this.shadow.getElementById('bp-drawer').classList.remove('open');
    },

    openLogoutGuardModal(origEl) {
      const backdrop = this.shadow.getElementById('bp-logout-modal');
      backdrop.classList.add('open');

      const close = () => backdrop.classList.remove('open');
      this.shadow.getElementById('bp-guard-cancel').onclick = close;
      this.shadow.getElementById('bp-guard-open-switcher').onclick = () => {
        close();
        this.openDrawerTab('accounts');
      };
      this.shadow.getElementById('bp-guard-local-clear').onclick = () => {
        close();
        AccountManager.clearLocalSessionOnly();
      };
      this.shadow.getElementById('bp-guard-force-logout').onclick = () => {
        close();
        if (origEl) {
          origEl.dataset.bpAllowLogout = '1';
          origEl.click();
          setTimeout(() => delete origEl.dataset.bpAllowLogout, 500);
        }
      };
    },

    toast(message, type = 'info') {
      const stack = this.shadow?.getElementById('bp-toasts');
      if (!stack) return;
      const el = document.createElement('div');
      el.className = `bp-toast ${type}`;
      el.textContent = message;
      stack.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.25s';
        setTimeout(() => el.remove(), 260);
      }, 2800);
    },

    showPlayerOsd(text) {
      const osd = this.shadow?.getElementById('bp-osd');
      if (!osd) return;
      osd.textContent = text;
      osd.classList.add('show');
      if (this.osdTimer) clearTimeout(this.osdTimer);
      this.osdTimer = setTimeout(() => {
        osd.classList.remove('show');
      }, 950);
    },

    refreshAll() {
      this.updatePill();
      if (this.drawerOpen) {
        this.renderActiveTab();
      }
    },

    syncPillVisibility(settings = Store.getSettings()) {
      const hidden = settings.pillHidden || (settings.hidePillFullscreen && PlayerEngine.isFullscreenMode());
      this.shadow?.getElementById('bp-pill')?.classList.toggle('hidden', Boolean(hidden));
    },

    updatePill() {
      if (!this.shadow) return;
      const settings = Store.getSettings();
      const pill = this.shadow.getElementById('bp-pill');
      const avatarEl = this.shadow.getElementById('bp-pill-avatar');
      const speedEl = this.shadow.getElementById('bp-pill-speed');
      const countEl = this.shadow.getElementById('bp-pill-count');

      pill.classList.toggle('docked', Boolean(settings.autoDockPill));
      this.syncPillVisibility(settings);

      const accounts = Store.getAccounts();
      const activeUid = Store.getActiveUid();
      const activeAcc = accounts.find((a) => String(a.uid) === activeUid);
      const face = activeAcc?.face || AccountManager.currentNav?.face || '';
      const name = activeAcc?.alias || activeAcc?.uname || AccountManager.currentNav?.uname || 'B';

      if (face) {
        avatarEl.innerHTML = `<img src="${escapeHtml(face)}" referrerpolicy="no-referrer" alt="" />`;
      } else {
        avatarEl.textContent = name.slice(0, 1).toUpperCase();
      }

      speedEl.textContent = SpeedUtils.format(PlayerEngine.activeSpeed);
      countEl.textContent = accounts.length > 0 ? `${accounts.length}号` : '多号';
    },

    renderActiveTab() {
      if (!this.shadow) return;
      this.shadow.querySelectorAll('.bp-tab').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
      });
      const body = this.shadow.getElementById('bp-body');
      if (this.activeTab === 'accounts') this.renderAccountsTab(body);
      else if (this.activeTab === 'speed') this.renderSpeedTab(body);
      else if (this.activeTab === 'download') this.renderDownloadTab(body);
      else if (this.activeTab === 'beauty') this.renderBeautyTab(body);
      else if (this.activeTab === 'more') this.renderMoreTab(body);
    },

    // ---------- Tab 1: 多账号无感切换 ----------
    renderAccountsTab(body) {
      const settings = Store.getSettings();
      const accounts = Store.getAccounts();
      const activeUid = Store.getActiveUid();
      const cookieOk = CookieBridge.isSupported();
      const qrCanvas = this.qrViewOpen && body.querySelector('#bp-qr-canvas');
      const qrStatus = this.qrViewOpen && body.querySelector('#bp-qr-status');

      body.innerHTML = `
        ${!cookieOk ? `
          <div class="bp-alert">
            ⚠️ 检测到当前油猴管理器未开放 <code>GM_cookie</code>（无法读写 B 站 HttpOnly <code>SESSDATA</code>）。请使用 <b>Tampermonkey 5.0+</b> 或 <b>ScriptCat（脚本猫）</b> 以启用无感多账号秒切！
          </div>
        ` : ''}

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔄 切号模式</span>
            <span class="bp-muted">快捷键 <span class="bp-kbd">Alt+1~9</span></span>
          </div>
          <div class="bp-segment">
            <button class="bp-seg-btn ${settings.switchMode === 'silent' ? 'active' : ''}" data-mode="silent">⚡ 零打断静默切</button>
            <button class="bp-seg-btn ${settings.switchMode === 'reload' ? 'active' : ''}" data-mode="reload">🔄 保进度重载切</button>
          </div>
          <div class="bp-muted" style="margin-top: 6px; line-height: 1.45;">
            ${
              settings.switchMode === 'silent'
                ? '不刷新页面、视频一帧不停！立即切换全站 Cookie 与新开页身份。如需同步当前页大会员画质，点下方「保进度刷新」即可。'
                : '切换后自动记忆当前视频进度、倍速与宽屏状态并刷新，整页画质/三连/评论区 100% 彻底同步。'
            }
          </div>
        </div>

        <div class="bp-btn-group" style="margin-bottom: 10px;">
          <button class="bp-btn bp-btn-primary" id="bp-acc-qr-btn" style="flex:1;">📱 扫码添加新号 (不踢当前号)</button>
          <button class="bp-btn bp-btn-blue" id="bp-acc-capture-btn" title="把当前已登录的账号保存到库中">💾 保存当前</button>
        </div>

        ${this.qrViewOpen ? `
          <div class="bp-qr-box" id="bp-qr-box">
            <div class="bp-row" style="width: 100%;">
              <span style="font-weight:700; font-size:12.5px;">📱 独立扫码添加账号</span>
              <div>
                <button class="bp-btn bp-btn-sm" id="bp-qr-refresh">🔄 刷新码</button>
                <button class="bp-btn bp-btn-sm" id="bp-qr-close">收起</button>
              </div>
            </div>
            <div class="bp-qr-canvas-wrap">
              <canvas id="bp-qr-canvas" width="188" height="188"></canvas>
            </div>
            <div class="bp-qr-status" id="bp-qr-status">正在生成二维码...</div>
          </div>
        ` : ''}

        ${this.manualImportOpen ? `
          <div class="bp-card" id="bp-import-box">
            <div class="bp-card-title">
              <span>🔑 手动导入 Cookie / JSON 备份</span>
              <button class="bp-icon-btn" id="bp-import-close" style="width:22px;height:22px;">✕</button>
            </div>
            <input class="bp-input" id="bp-import-alias" placeholder="备注名（可选，如：大会员主号 / 学习小号）" style="width:100%; margin-bottom:6px;" />
            <textarea class="bp-textarea" id="bp-import-text" placeholder="粘贴 Cookie 字符串（含 SESSDATA=...; bili_jct=...; DedeUserID=...）或之前导出的 JSON 备份"></textarea>
            <div class="bp-btn-group" style="margin-top:8px; justify-content:flex-end;">
              <button class="bp-btn bp-btn-sm" id="bp-export-json">📤 导出账号库 JSON</button>
              <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-import-confirm">导入保存</button>
            </div>
          </div>
        ` : ''}

        <div class="bp-card">
          <div class="bp-card-title">
            <span>👥 已在线账号库 (${accounts.length})</span>
            <div style="display:flex; gap:4px;">
              <button class="bp-btn bp-btn-sm" id="bp-acc-verify-all" title="检测所有账号登录态是否有效">🩺 检测</button>
              <button class="bp-btn bp-btn-sm" id="bp-acc-import-toggle" title="导入导出备份">📦 备份</button>
            </div>
          </div>

          ${accounts.length === 0 ? `
            <div style="text-align:center; padding: 18px 8px; color: var(--bp-muted);">
              还没有保存账号哦～<br/>点击上方 <b>「💾 保存当前」</b> 或 <b>「📱 扫码添加新号」</b> 即可开始无感秒切！
            </div>
          ` : `
            <div class="bp-acc-list">
              ${accounts
                .map((acc, idx) => {
                  const isActive = String(acc.uid) === activeUid;
                  const displayName = acc.alias || acc.uname || `UID_${acc.uid}`;
                  const isEditing = this.editingAliasUid === String(acc.uid);
                  return `
                    <div class="bp-acc-item ${isActive ? 'active' : ''}" data-uid="${escapeHtml(acc.uid)}">
                      <img class="bp-acc-avatar" src="${escapeHtml(acc.face || 'https://i0.hdslb.com/bfs/face/member/noface.jpg')}" referrerpolicy="no-referrer" alt="" />
                      <div class="bp-acc-info">
                        ${isEditing ? `
                          <div style="display:flex; gap:4px; margin-bottom:4px;" data-stop="1">
                            <input class="bp-input bp-alias-input" data-uid="${escapeHtml(acc.uid)}" value="${escapeHtml(acc.alias || '')}" placeholder="输入备注名" style="flex:1; padding:3px 6px;" />
                            <button class="bp-btn bp-btn-primary bp-btn-sm bp-alias-save" data-uid="${escapeHtml(acc.uid)}">存</button>
                          </div>
                        ` : `
                          <div class="bp-acc-name-row">
                            <span class="bp-acc-name" title="${escapeHtml(acc.uname)}">${escapeHtml(displayName)}</span>
                            ${isActive ? '<span class="bp-badge bp-badge-active">当前</span>' : ''}
                            ${acc.vipStatus ? `<span class="bp-badge bp-badge-vip">${escapeHtml(acc.vipLabel || '大会员')}</span>` : ''}
                            ${acc.status === 'expired' ? '<span class="bp-badge bp-badge-expired">已过期</span>' : ''}
                            ${idx < 9 ? `<span class="bp-badge bp-badge-key">Alt+${idx + 1}</span>` : ''}
                          </div>
                        `}
                        <div class="bp-acc-sub">
                          <span class="bp-badge bp-badge-lv">Lv${acc.level ?? 0}</span>
                          <span>UID:${escapeHtml(acc.uid)}</span>
                          ${acc.money !== null && acc.money !== undefined ? `<span>🪙${acc.money}</span>` : ''}
                        </div>
                      </div>
                      <div class="bp-acc-actions" data-stop="1">
                        <button class="bp-icon-btn bp-act-reload-switch" data-uid="${escapeHtml(acc.uid)}" title="切到此号并保进度刷新当前页">🔄</button>
                        <button class="bp-icon-btn bp-act-edit" data-uid="${escapeHtml(acc.uid)}" title="设置备注名">✏️</button>
                        <button class="bp-icon-btn bp-act-del" data-uid="${escapeHtml(acc.uid)}" title="从列表中移除（不会注销服务端）">🗑️</button>
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
          `}
        </div>

        <div class="bp-btn-group" style="justify-content: space-between;">
          <button class="bp-btn bp-btn-sm" id="bp-acc-reload-sync" title="保进度刷新当前页以同步画质/三连状态">🔄 保进度刷新当前页</button>
          <button class="bp-btn bp-btn-sm" id="bp-acc-local-clear" title="仅删除浏览器 Cookie，不通知 B 站退出原账号">🧹 仅清本地Cookie登新号</button>
        </div>
      `;

      // 面板刷新时保留已经绘好的二维码及其状态。
      if (qrCanvas) body.querySelector('#bp-qr-canvas')?.replaceWith(qrCanvas);
      if (qrStatus) body.querySelector('#bp-qr-status')?.replaceWith(qrStatus);
      // 绑定事件
      body.querySelectorAll('.bp-seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          Store.saveSettings({ switchMode: btn.dataset.mode });
          this.renderAccountsTab(body);
        });
      });

      body.querySelector('#bp-acc-capture-btn')?.addEventListener('click', async () => {
        await AccountManager.captureCurrentAccount({ silent: false });
        this.refreshAll();
      });

      body.querySelector('#bp-acc-qr-btn')?.addEventListener('click', () => {
        this.qrViewOpen = true;
        this.manualImportOpen = false;
        this.renderAccountsTab(body);
        this.launchQrInPanel();
      });

      body.querySelector('#bp-qr-refresh')?.addEventListener('click', () => this.launchQrInPanel());
      body.querySelector('#bp-qr-close')?.addEventListener('click', () => {
        AccountManager.stopQrLogin();
        this.qrViewOpen = false;
        this.renderAccountsTab(body);
      });

      body.querySelector('#bp-acc-verify-all')?.addEventListener('click', () => AccountManager.verifyAllAccounts());

      body.querySelector('#bp-acc-import-toggle')?.addEventListener('click', () => {
        this.manualImportOpen = !this.manualImportOpen;
        this.renderAccountsTab(body);
      });
      body.querySelector('#bp-import-close')?.addEventListener('click', () => {
        this.manualImportOpen = false;
        this.renderAccountsTab(body);
      });

      body.querySelector('#bp-export-json')?.addEventListener('click', () => {
        const data = JSON.stringify(Store.getAccounts(), null, 2);
        if (typeof GM_setClipboard === 'function') {
          GM_setClipboard(data);
        } else {
          navigator.clipboard?.writeText(data);
        }
        this.toast('已复制多账号 JSON 备份到剪贴板（含登录凭证，请妥善保管！）', 'success');
      });

      body.querySelector('#bp-import-confirm')?.addEventListener('click', async () => {
        const text = body.querySelector('#bp-import-text')?.value?.trim() || '';
        const alias = body.querySelector('#bp-import-alias')?.value || '';
        if (!text) return this.toast('请先粘贴 Cookie 或 JSON 备份内容', 'warn');

        if (text.startsWith('[')) {
          try {
            const arr = JSON.parse(text);
            if (!Array.isArray(arr)) throw new Error('JSON 须为数组');
            let count = 0;
            for (const item of arr) {
              if (item && item.uid && item.cookies?.SESSDATA) {
                AccountManager.upsertAccount(item);
                count++;
              }
            }
            this.manualImportOpen = false;
            this.toast(`成功导入 ${count} 个账号！`, 'success');
            this.refreshAll();
          } catch (err) {
            this.toast(`JSON 解析失败：${err.message}`, 'error');
          }
          return;
        }

        const ok = await AccountManager.importManualCookie(text, alias);
        if (ok) {
          this.manualImportOpen = false;
          this.refreshAll();
        }
      });

      body.querySelector('#bp-acc-reload-sync')?.addEventListener('click', () => {
        PlayerEngine.saveResumeState();
        window.location.reload();
      });

      body.querySelector('#bp-acc-local-clear')?.addEventListener('click', () => {
        AccountManager.clearLocalSessionOnly();
      });

      // 账号列表点击秒切 / 操作按钮
      body.querySelectorAll('.bp-acc-item').forEach((item) => {
        item.addEventListener('click', (e) => {
          if (e.target.closest('[data-stop="1"]')) return;
          const uid = item.dataset.uid;
          if (uid) AccountManager.switchTo(uid);
        });
      });

      body.querySelectorAll('.bp-act-reload-switch').forEach((btn) => {
        btn.addEventListener('click', () => AccountManager.switchTo(btn.dataset.uid, 'reload'));
      });

      body.querySelectorAll('.bp-act-edit').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.editingAliasUid = this.editingAliasUid === btn.dataset.uid ? null : btn.dataset.uid;
          this.renderAccountsTab(body);
          body.querySelector('.bp-alias-input')?.focus();
        });
      });

      body.querySelectorAll('.bp-alias-save').forEach((btn) => {
        btn.addEventListener('click', () => {
          const input = body.querySelector(`.bp-alias-input[data-uid="${btn.dataset.uid}"]`);
          AccountManager.updateAlias(btn.dataset.uid, input?.value || '');
          this.editingAliasUid = null;
          this.toast('备注已更新', 'success');
          this.renderAccountsTab(body);
        });
      });

      body.querySelectorAll('.bp-act-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          AccountManager.deleteAccount(btn.dataset.uid);
          this.toast('已从列表移除（服务端登录态未受影响）', 'info');
          this.refreshAll();
        });
      });
    },

    launchQrInPanel() {
      const canvas = this.shadow.getElementById('bp-qr-canvas');
      const statusEl = this.shadow.getElementById('bp-qr-status');
      if (!canvas || !statusEl) return;

      AccountManager.startQrLogin({
        onQrReady: (qrUrl) => QRCodeEngine.renderToCanvas(canvas, qrUrl, 188),
        onStatus: (msg, type) => {
          const el = this.shadow.getElementById('bp-qr-status');
          if (!el) return;
          el.textContent = msg;
          el.className = `bp-qr-status ${type || ''}`;
        },
        onSuccess: (info) => {
          this.qrViewOpen = false;
          this.toast(`🎉 已无感添加新账号「${info.uname}」，随时一键秒切！`, 'success');
          this.refreshAll();
        },
        onError: (msg) => {
          const el = this.shadow.getElementById('bp-qr-status');
          if (el) {
            el.textContent = `❌ ${msg}`;
            el.className = 'bp-qr-status expired';
          }
        },
      });
    },

    // ---------- Tab 2: 自定义倍速引擎 ----------
    renderSpeedTab(body) {
      const settings = Store.getSettings();
      const cur = PlayerEngine.activeSpeed;

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-speed-hero">
            <div>
              <div class="bp-muted">当前视频播放倍速</div>
              <div class="bp-speed-readout" id="bp-speed-display">${SpeedUtils.format(cur)}</div>
            </div>
            <div class="bp-btn-group">
              <button class="bp-btn" id="bp-spd-minus">-${settings.speedStep}</button>
              <button class="bp-btn bp-btn-blue" id="bp-spd-reset">1.0x</button>
              <button class="bp-btn" id="bp-spd-plus">+${settings.speedStep}</button>
            </div>
          </div>

          <input class="bp-slider" type="range" id="bp-spd-slider" min="0.1" max="8" step="0.05" value="${Math.min(8, cur)}" />
          <div class="bp-row" style="margin-top:8px;">
            <span class="bp-muted">精准输入 (0.1x ~ 16x)：</span>
            <div style="display:flex; gap:5px;">
              <input class="bp-input" type="number" id="bp-spd-input" min="0.1" max="16" step="0.05" value="${cur}" style="width:74px;" />
              <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-spd-apply">应用</button>
            </div>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🎯 快捷倍速档位 (同步注入 B 站原生菜单)</span>
            <button class="bp-btn bp-btn-sm" id="bp-spd-reset-presets">恢复默认</button>
          </div>
          <div class="bp-chips" id="bp-spd-chips">
            ${settings.speedPresets
              .map(
                (p) => `
              <button class="bp-chip ${Math.abs(p - cur) < 0.01 ? 'active' : ''}" data-rate="${p}">
                <span>${SpeedUtils.format(p)}</span>
                ${p !== 1.0 ? `<span class="bp-chip-del" data-del="${p}" title="删除此档位">×</span>` : ''}
              </button>`
              )
              .join('')}
          </div>
          <div class="bp-row" style="margin-top:10px;">
            <input class="bp-input" type="number" id="bp-spd-add-val" min="0.1" max="16" step="0.05" placeholder="添加自定义倍速如 2.75" style="flex:1;" />
            <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-spd-add-btn">+ 添加档位</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>🧠 倍速记忆与冲刺设置</span></div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">倍速记忆方式</div>
              <div class="bp-toggle-desc">
                ${(() => {
                  const up = PlayerEngine.getUploaderInfo();
                  if (settings.speedRememberMode === 'per_uploader' && up.mid) {
                    const saved = Store.getUploaderSpeed(up.mid);
                    return `当前 UP：${escapeHtml(up.name || up.mid)}${saved ? `（已记 ${SpeedUtils.format(saved)}）` : '（未单独设置）'}`;
                  }
                  return '切换视频或刷新后的默认行为';
                })()}
              </div>
            </div>
            <select class="bp-select" id="bp-spd-remember">
              <option value="global" ${settings.speedRememberMode === 'global' ? 'selected' : ''}>全局记住</option>
              <option value="per_uploader" ${settings.speedRememberMode === 'per_uploader' ? 'selected' : ''}>按 UP 主记住</option>
              <option value="per_video" ${settings.speedRememberMode === 'per_video' ? 'selected' : ''}>按单视频记住</option>
              <option value="session" ${settings.speedRememberMode === 'session' ? 'selected' : ''}>仅本次会话</option>
            </select>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">快捷键增减步进</div>
              <div class="bp-toggle-desc"><span class="bp-kbd">X</span>/<span class="bp-kbd">C</span> 或 <span class="bp-kbd">[</span>/<span class="bp-kbd">]</span> 每次调幅</div>
            </div>
            <select class="bp-select" id="bp-spd-step">
              <option value="0.1" ${settings.speedStep == 0.1 ? 'selected' : ''}>0.10x</option>
              <option value="0.25" ${settings.speedStep == 0.25 ? 'selected' : ''}>0.25x</option>
              <option value="0.5" ${settings.speedStep == 0.5 ? 'selected' : ''}>0.50x</option>
            </select>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🚀 长按临时冲刺倍速</div>
              <div class="bp-toggle-desc">按住立刻加速，松手瞬间恢复原速</div>
            </div>
            <div style="display:flex; gap:5px; align-items:center;">
              <select class="bp-select" id="bp-sprint-key">
                <option value="Backquote" ${settings.sprintKey === 'Backquote' ? 'selected' : ''}>长按 \` 键</option>
                <option value="ArrowRight" ${settings.sprintKey === 'ArrowRight' ? 'selected' : ''}>长按 → 键</option>
              </select>
              <input class="bp-input" type="number" id="bp-sprint-speed" min="1.5" max="16" step="0.25" value="${settings.sprintSpeed}" style="width:58px;" />
            </div>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">快捷键开关 (<span class="bp-kbd">Z</span>/<span class="bp-kbd">X</span>/<span class="bp-kbd">C</span>)</div>
              <div class="bp-toggle-desc"><span class="bp-kbd">Z</span> 键在 1.0x 与上次倍速间一键来回切</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-spd-hotkeys" ${settings.enableSpeedHotkeys ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
        </div>
      `;

      const slider = body.querySelector('#bp-spd-slider');
      const input = body.querySelector('#bp-spd-input');
      const display = body.querySelector('#bp-speed-display');

      const updateLive = (v) => {
        PlayerEngine.setSpeed(v);
        if (display) display.textContent = SpeedUtils.format(PlayerEngine.activeSpeed);
        if (input) input.value = PlayerEngine.activeSpeed;
        if (slider) slider.value = Math.min(8, PlayerEngine.activeSpeed);
        body.querySelectorAll('.bp-chip').forEach((ch) => {
          ch.classList.toggle('active', Math.abs(parseFloat(ch.dataset.rate) - PlayerEngine.activeSpeed) < 0.01);
        });
      };

      body.querySelector('#bp-spd-minus')?.addEventListener('click', () => updateLive(PlayerEngine.activeSpeed - settings.speedStep));
      body.querySelector('#bp-spd-plus')?.addEventListener('click', () => updateLive(PlayerEngine.activeSpeed + settings.speedStep));
      body.querySelector('#bp-spd-reset')?.addEventListener('click', () => updateLive(1.0));
      slider?.addEventListener('input', () => updateLive(parseFloat(slider.value)));
      body.querySelector('#bp-spd-apply')?.addEventListener('click', () => updateLive(parseFloat(input.value)));

      body.querySelectorAll('.bp-chip').forEach((chip) => {
        chip.addEventListener('click', (e) => {
          const del = e.target.closest('.bp-chip-del');
          if (del) {
            e.stopPropagation();
            const delVal = parseFloat(del.dataset.del);
            const next = Store.getSettings().speedPresets.filter((x) => Math.abs(x - delVal) > 0.001);
            Store.saveSettings({ speedPresets: next });
            PlayerEngine.injectNativeRateMenu();
            this.renderSpeedTab(body);
            return;
          }
          updateLive(parseFloat(chip.dataset.rate));
        });
      });

      body.querySelector('#bp-spd-add-btn')?.addEventListener('click', () => {
        const valEl = body.querySelector('#bp-spd-add-val');
        const v = SpeedUtils.clamp(parseFloat(valEl.value));
        if (!valEl.value) return this.toast('请输入倍速数值', 'warn');
        const next = SpeedUtils.normalizePresets([...Store.getSettings().speedPresets, v]);
        Store.saveSettings({ speedPresets: next });
        PlayerEngine.injectNativeRateMenu();
        this.toast(`已添加 ${SpeedUtils.format(v)} 档位`, 'success');
        this.renderSpeedTab(body);
      });

      body.querySelector('#bp-spd-reset-presets')?.addEventListener('click', () => {
        Store.saveSettings({ speedPresets: DEFAULT_SETTINGS.speedPresets });
        PlayerEngine.injectNativeRateMenu();
        this.toast('已恢复默认倍速档位', 'info');
        this.renderSpeedTab(body);
      });

      body.querySelector('#bp-spd-remember')?.addEventListener('change', (e) => {
        Store.saveSettings({ speedRememberMode: e.target.value });
        this.toast('倍速记忆策略已保存', 'success');
      });
      body.querySelector('#bp-spd-step')?.addEventListener('change', (e) => {
        Store.saveSettings({ speedStep: parseFloat(e.target.value) });
        this.renderSpeedTab(body);
      });
      body.querySelector('#bp-sprint-key')?.addEventListener('change', (e) => {
        Store.saveSettings({ sprintKey: e.target.value });
        this.toast('冲刺触发键已更新', 'success');
      });
      body.querySelector('#bp-sprint-speed')?.addEventListener('change', (e) => {
        Store.saveSettings({ sprintSpeed: SpeedUtils.clamp(parseFloat(e.target.value)) });
        this.toast('冲刺倍速已保存', 'success');
      });
      body.querySelector('#bp-spd-hotkeys')?.addEventListener('change', (e) => {
        Store.saveSettings({ enableSpeedHotkeys: e.target.checked });
      });
    },

    // ---------- Tab 3: 音视频下载中心 ----------
    renderDownloadTab(body) {
      const currentKey = UrlCleaner.getVideoKey();
      const isVideoLike = PlayerEngine.isVideoPage();
      const dl = MediaDownloader;

      // 首次打开或切换到新视频时自动触发解析
      if (isVideoLike && !dl.resolving && dl.resolvedKey !== currentKey && !dl.resolveError) {
        dl.resolveCurrentVideo();
      }
      // 同步拉取多 P / 合集 / 番剧 / 播单批量队列目录
      const batchRoot = dl.getBatchRootKey();
      if (isVideoLike && batchRoot && !dl.batch.running && !dl.batch.loading && !dl.batch.loadError && dl.batch.catalogRootKey !== batchRoot) {
        dl.resolveBatchCatalog();
      }

      const data = dl.resolvedKey === currentKey ? dl.resolvedData : null;
      const task = dl.task;
      const b = dl.batch;
      const activeGroup = dl.getActiveBatchGroup();
      const selectedCount = activeGroup
        ? activeGroup.items.filter((it) => b.selectedIds.has(it.id)).length
        : 0;
      const retryableCount = activeGroup
        ? activeGroup.items.filter((it) => {
            const st = b.itemStates[it.id]?.status;
            return st === 'error' || st === 'cancelled';
          }).length
        : 0;

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title">
            <span>⬇️ B 站音视频无损下载</span>
            <button class="bp-btn bp-btn-sm" id="bp-dl-refresh">${dl.resolving ? '解析中...' : '🔄 重新解析'}</button>
          </div>

          ${!isVideoLike ? `
            <div style="text-align:center; padding: 16px 8px; color: var(--bp-muted); line-height: 1.6;">
              请先打开任意 <b>B 站视频页</b> 或 <b>番剧播放页</b>，<br/>即可一键解析并下载高清 MP4 视频与纯音频！
            </div>
          ` : dl.resolving ? `
            <div style="text-align:center; padding: 18px 8px; color: var(--bp-muted);">
              ⏳ 正在通过 WBI 安全接口解析当前视频最高画质与无损音轨...
            </div>
          ` : dl.resolveError ? `
            <div class="bp-alert">${escapeHtml(dl.resolveError)}</div>
            <button class="bp-btn bp-btn-primary" id="bp-dl-retry" style="width:100%;">重试解析</button>
          ` : data ? `
            <div style="margin-bottom:10px;">
              <div style="font-weight:700; font-size:12.5px; color:#fff; line-height:1.4; margin-bottom:4px;">
                ${escapeHtml(data.meta.title)}${data.meta.partTitle ? ` · ${escapeHtml(data.meta.partTitle)}` : ''}
              </div>
              <div class="bp-muted" style="display:flex; gap:8px; flex-wrap:wrap;">
                <span>${escapeHtml(data.meta.bvid || `ep${data.meta.epId}`)}</span>
                ${data.duration ? `<span>⏱️ ${formatTime(data.duration)}</span>` : ''}
                <span>🎞️ ${data.videos.length} 路视频</span>
                <span>🎵 ${data.audios.length} 路音频</span>
              </div>
            </div>

            ${data.videos.length > 0 ? `
              <div class="bp-dl-field">
                <label>视频画质 & 编码（默认优先 H.264 兼容性最佳）</label>
                <select class="bp-select" id="bp-dl-video-sel">
                  ${data.videos
                    .map(
                      (v, i) =>
                        `<option value="${i}" ${i === dl.selectedVideoIdx ? 'selected' : ''}>${escapeHtml(v.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>
            ` : ''}

            ${data.audios.length > 0 ? `
              <div class="bp-dl-field">
                <label>音频音质（支持 M4A / Hi-Res 无损 FLAC / 杜比）</label>
                <select class="bp-select" id="bp-dl-audio-sel">
                  ${data.audios
                    .map(
                      (a, i) =>
                        `<option value="${i}" ${i === dl.selectedAudioIdx ? 'selected' : ''}>${escapeHtml(a.label)}</option>`
                    )
                    .join('')}
                </select>
              </div>
            ` : ''}

            <div class="bp-btn-group" style="flex-direction:column; gap:7px; margin-top:10px;">
              ${(() => {
                const estBytes = dl.getEstimatedMergedBytes(data);
                if (estBytes >= dl.LARGE_FILE_WARN_BYTES) {
                  return `<div class="bp-alert" id="bp-dl-size-warn" style="margin:0;">⚠️ 预估合并体积约 <b>${dl.formatBytes(estBytes)}</b>，超大文件在浏览器内合并可能占用较高内存，推荐改用下方「复制 FFmpeg 命令行」或分轨下载。</div>`;
                }
                return `<div id="bp-dl-size-warn" style="display:none;"></div>`;
              })()}
              ${data.videos.length > 0 && data.audios.length > 0 ? `
                <button class="bp-btn bp-btn-primary" id="bp-dl-merged" ${task.active ? 'disabled' : ''}>
                  🎬 一键下载音画合一 MP4（本地无损合并${dl.getEstimatedMergedBytes(data) > 0 ? ` · 约 ${dl.formatBytes(dl.getEstimatedMergedBytes(data))}` : ''}）
                </button>
              ` : ''}
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px;">
                ${data.audios.length > 0 ? `
                  <button class="bp-btn bp-btn-blue" id="bp-dl-audio" ${task.active ? 'disabled' : ''}>
                    🎵 仅下纯音频
                  </button>
                ` : ''}
                ${data.videos.length > 0 ? `
                  <button class="bp-btn" id="bp-dl-video" ${task.active ? 'disabled' : ''}>
                    🎞️ 仅下纯视频
                  </button>
                ` : ''}
              </div>
              ${data.directMp4 ? `
                <button class="bp-btn" id="bp-dl-direct" ${task.active ? 'disabled' : ''}>
                  ⚡ ${escapeHtml(data.directMp4.label)}${data.directMp4.size ? ` (${dl.formatBytes(data.directMp4.size)})` : ''}
                </button>
              ` : ''}
              ${data.videos.length > 0 && data.audios.length > 0 ? `
                <button class="bp-btn bp-btn-sm" id="bp-dl-ffmpeg" title="超大 4K/8K 长视频推荐复制命令用本地 FFmpeg 下载">
                  📋 复制 FFmpeg 命令行（超大 4K/8K 推荐）
                </button>
              ` : ''}
            </div>
          ` : `
            <div style="text-align:center; padding: 14px 8px;">
              <button class="bp-btn bp-btn-primary" id="bp-dl-start-parse">🔍 解析当前视频音视频流</button>
            </div>
          `}
        </div>

        <div class="bp-card" id="bp-dl-progress-card" style="display:${task.active ? 'block' : 'none'};">
          <div class="bp-row">
            <span style="font-weight:700; font-size:12px;" id="bp-dl-stage">${escapeHtml(task.stage)}</span>
            <span style="color:var(--bp-pink); font-weight:700; font-variant-numeric:tabular-nums;" id="bp-dl-pct">${task.percent}%</span>
          </div>
          <div class="bp-progress-track">
            <div class="bp-progress-fill" id="bp-dl-bar" style="width:${task.percent}%;"></div>
          </div>
          <div class="bp-row">
            <span class="bp-muted" id="bp-dl-detail">${escapeHtml(task.detail)}</span>
            <button class="bp-btn bp-btn-danger bp-btn-sm" id="bp-dl-abort">✕ 取消</button>
          </div>
        </div>

        ${isVideoLike && (b.loading || b.groups.length > 0 || b.loadError) ? `
          <div class="bp-card" id="bp-batch-card">
            <div class="bp-card-title">
              <span>📚 多 P / 合集批量下载队列</span>
              <button class="bp-btn bp-btn-sm" id="bp-batch-refresh" ${b.running ? 'disabled' : ''}>${b.loading ? '读取中...' : '🔄 刷新'}</button>
            </div>
            ${b.loading ? `
              <div class="bp-muted" style="text-align:center;padding:10px 0;">⏳ 正在读取分 P / 合集 / 选集目录...</div>
            ` : b.loadError ? `
              <div class="bp-alert" style="margin:0;">${escapeHtml(b.loadError)}</div>
            ` : activeGroup ? `
              ${b.groups.length > 1 ? `
                <div class="bp-batch-groups">
                  ${b.groups.map((g) => `
                    <button class="bp-btn bp-btn-sm ${g.key === activeGroup.key ? 'bp-btn-primary' : ''}" data-batch-group="${escapeHtml(g.key)}" ${b.running ? 'disabled' : ''}>${escapeHtml(g.label)}</button>
                  `).join('')}
                </div>
              ` : ''}
              <div class="bp-batch-toolbar">
                <div class="bp-btn-group" style="gap:4px;">
                  <button class="bp-btn bp-btn-sm" id="bp-batch-all" ${b.running ? 'disabled' : ''}>全选</button>
                  <button class="bp-btn bp-btn-sm" id="bp-batch-inv" ${b.running ? 'disabled' : ''}>反选</button>
                  <button class="bp-btn bp-btn-sm" id="bp-batch-after" ${b.running ? 'disabled' : ''}>从当前往后</button>
                  <button class="bp-btn bp-btn-sm" id="bp-batch-none" ${b.running ? 'disabled' : ''}>清空</button>
                </div>
                <span class="bp-muted" id="bp-batch-count">已选 ${selectedCount} / ${activeGroup.items.length} 集</span>
              </div>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">
                <select class="bp-select" id="bp-batch-mode" ${b.running ? 'disabled' : ''}>
                  <option value="merged" ${b.mode === 'merged' ? 'selected' : ''}>🎬 音画合一 MP4</option>
                  <option value="audio" ${b.mode === 'audio' ? 'selected' : ''}>🎵 仅纯音频</option>
                  <option value="video" ${b.mode === 'video' ? 'selected' : ''}>🎞️ 仅纯视频</option>
                </select>
                ${b.mode === 'audio' ? `
                  <select class="bp-select" id="bp-batch-spec" ${b.running ? 'disabled' : ''}>
                    <option value="192k" ${b.audioPref === '192k' ? 'selected' : ''}>192K M4A (推荐)</option>
                    <option value="best" ${b.audioPref === 'best' ? 'selected' : ''}>最高音质 (含 FLAC)</option>
                    <option value="132k" ${b.audioPref === '132k' ? 'selected' : ''}>132K M4A (省空间)</option>
                  </select>
                ` : `
                  <select class="bp-select" id="bp-batch-spec" ${b.running ? 'disabled' : ''}>
                    <option value="best" ${b.targetQn === 'best' ? 'selected' : ''}>最高可用画质</option>
                    <option value="120" ${b.targetQn === '120' ? 'selected' : ''}>4K 超清 (上限)</option>
                    <option value="116" ${b.targetQn === '116' ? 'selected' : ''}>1080P 60帧</option>
                    <option value="112" ${b.targetQn === '112' ? 'selected' : ''}>1080P+ 高码率</option>
                    <option value="80" ${b.targetQn === '80' ? 'selected' : ''}>1080P 高清</option>
                    <option value="64" ${b.targetQn === '64' ? 'selected' : ''}>720P 高清</option>
                    <option value="32" ${b.targetQn === '32' ? 'selected' : ''}>480P 清晰</option>
                  </select>
                `}
              </div>
              <div class="bp-batch-list">
                ${activeGroup.items.map((it) => {
                  const st = b.itemStates[it.id];
                  const stCls = st?.status === 'done' ? 'is-done' : (st?.status === 'error' || st?.status === 'cancelled') ? 'is-err' : st?.status === 'running' ? 'is-run' : '';
                  const checked = b.selectedIds.has(it.id);
                  return `
                    <label class="bp-batch-item ${it.isCurrent ? 'is-current' : ''}">
                      <input type="checkbox" class="bp-batch-chk" data-item-id="${escapeHtml(it.id)}" ${checked ? 'checked' : ''} ${b.running ? 'disabled' : ''} />
                      <span class="bp-batch-badge">${escapeHtml(it.badge)}</span>
                      <span class="bp-batch-title" title="${escapeHtml(it.title)}">${escapeHtml(it.title)}</span>
                      ${it.vipBadge ? `<span class="bp-batch-vip">${escapeHtml(it.vipBadge)}</span>` : ''}
                      ${it.duration ? `<span class="bp-batch-dur">${formatTime(it.duration)}</span>` : ''}
                      <span class="bp-batch-status ${stCls}" data-batch-status="${escapeHtml(it.id)}" title="${escapeHtml(st?.error || '')}">${escapeHtml(st?.text || '')}</span>
                    </label>
                  `;
                }).join('')}
              </div>
              <div class="bp-btn-group" style="flex-direction:column; gap:6px;">
                <button class="bp-btn bp-btn-primary" id="bp-batch-start" ${(selectedCount === 0 || task.active) ? 'disabled' : ''}>
                  🚀 开始批量下载 (${selectedCount} 集)
                </button>
                ${!task.active && retryableCount > 0 ? `
                  <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-batch-retry">
                    🔄 重试失败/取消项 (${retryableCount} 集)
                  </button>
                ` : ''}
              </div>
            ` : ''}
          </div>
        ` : ''}

        <div class="bp-card">
          <div class="bp-card-title"><span>🧰 快捷提取</span></div>
          <div class="bp-btn-group">
            <button class="bp-btn bp-btn-sm" id="bp-dl-cover">🖼️ 提取高清封面</button>
            <button class="bp-btn bp-btn-sm" id="bp-dl-clean-url">🔗 复制纯净链接</button>
            <button class="bp-btn bp-btn-sm" id="bp-dl-time-url">⏱️ 带进度链接</button>
          </div>
          <div class="bp-muted" style="margin-top:7px; line-height:1.45;">
            提示：高画质 (1080P+/60帧/4K) 与 Hi-Res 无损音质取决于当前账号权限，可先在「👥 多号」切到大会员号再点「🔄 重新解析」。
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>⚙️ 大文件下载引擎</span></div>
          ${(() => {
            const st = Store.getSettings();
            const canStream = typeof window.showSaveFilePicker === 'function';
            return `
              <div class="bp-toggle-row" style="padding:3px 0;">
                <div>
                  <div class="bp-toggle-label">分块断点续传 (≥24MB)</div>
                  <div class="bp-toggle-desc">按 8MB 分块拉取，单块失败自动重试不重头下载</div>
                </div>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-dl-opt-chunk" ${st.chunkedDownload !== false ? 'checked' : ''} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
              <div class="bp-toggle-row" style="padding:3px 0;">
                <div>
                  <div class="bp-toggle-label">Worker 后台线程合并</div>
                  <div class="bp-toggle-desc">独立线程执行 fMP4 封装，界面不卡顿（失败自动回退）</div>
                </div>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-dl-opt-worker" ${st.useWorkerMux !== false ? 'checked' : ''} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
              <div class="bp-toggle-row" style="padding:3px 0;">
                <div>
                  <div class="bp-toggle-label">流式直写磁盘 (实验性)</div>
                  <div class="bp-toggle-desc">${canStream ? '使用 File System Access API 边合并边写盘' : '当前浏览器不支持 showSaveFilePicker，自动回退 Blob'}</div>
                </div>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-dl-opt-stream" ${st.preferStreamSave ? 'checked' : ''} ${canStream ? '' : 'disabled'} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
            `;
          })()}
        </div>
      `;

      body.querySelector('#bp-dl-opt-chunk')?.addEventListener('change', (e) => {
        Store.saveSettings({ chunkedDownload: e.target.checked });
      });
      body.querySelector('#bp-dl-opt-worker')?.addEventListener('change', (e) => {
        Store.saveSettings({ useWorkerMux: e.target.checked });
      });
      body.querySelector('#bp-dl-opt-stream')?.addEventListener('change', (e) => {
        Store.saveSettings({ preferStreamSave: e.target.checked });
      });

      body.querySelector('#bp-dl-refresh')?.addEventListener('click', () => {
        dl.resolveError = '';
        dl.resolveCurrentVideo({ force: true });
      });
      body.querySelector('#bp-dl-retry')?.addEventListener('click', () => {
        dl.resolveError = '';
        dl.resolveCurrentVideo({ force: true });
      });
      body.querySelector('#bp-dl-start-parse')?.addEventListener('click', () => {
        dl.resolveCurrentVideo({ force: true });
      });

      const refreshMergedEstimate = () => {
        const estBytes = dl.getEstimatedMergedBytes(data);
        const mergeBtn = body.querySelector('#bp-dl-merged');
        if (mergeBtn) {
          mergeBtn.textContent = `🎬 一键下载音画合一 MP4（本地无损合并${estBytes > 0 ? ` · 约 ${dl.formatBytes(estBytes)}` : ''}）`;
        }
        const warnEl = body.querySelector('#bp-dl-size-warn');
        if (warnEl) {
          if (estBytes >= dl.LARGE_FILE_WARN_BYTES) {
            warnEl.style.display = '';
            warnEl.className = 'bp-alert';
            warnEl.style.margin = '0';
            warnEl.innerHTML = `⚠️ 预估合并体积约 <b>${dl.formatBytes(estBytes)}</b>，超大文件在浏览器内合并可能占用较高内存，推荐改用下方「复制 FFmpeg 命令行」或分轨下载。`;
          } else {
            warnEl.style.display = 'none';
          }
        }
      };

      body.querySelector('#bp-dl-video-sel')?.addEventListener('change', (e) => {
        dl.selectedVideoIdx = Number(e.target.value) || 0;
        refreshMergedEstimate();
      });
      body.querySelector('#bp-dl-audio-sel')?.addEventListener('change', (e) => {
        dl.selectedAudioIdx = Number(e.target.value) || 0;
        refreshMergedEstimate();
      });

      body.querySelector('#bp-dl-merged')?.addEventListener('click', () => dl.downloadMergedMp4());
      body.querySelector('#bp-dl-audio')?.addEventListener('click', () => dl.downloadAudioOnly());
      body.querySelector('#bp-dl-video')?.addEventListener('click', () => dl.downloadVideoOnly());
      body.querySelector('#bp-dl-direct')?.addEventListener('click', () => dl.downloadDirectMp4());
      body.querySelector('#bp-dl-ffmpeg')?.addEventListener('click', () => dl.copyFfmpegCommand());
      body.querySelector('#bp-dl-abort')?.addEventListener('click', () => dl.abortCurrent());

      body.querySelector('#bp-dl-cover')?.addEventListener('click', () => {
        const cover = PlayerEngine.getCoverUrl();
        if (!cover) return this.toast('当前页面未检测到高清封面地址', 'warn');
        window.open(cover, '_blank', 'noopener');
      });
      const copyLink = (withTime) => {
        const media = PlayerEngine.getMediaElement();
        const sec = withTime && media ? media.currentTime : null;
        const clean = UrlCleaner.clean(window.location.href, sec);
        if (typeof GM_setClipboard === 'function') GM_setClipboard(clean);
        else navigator.clipboard?.writeText(clean);
        this.toast(withTime ? `已复制带进度纯净链接 (${formatTime(sec || 0)})` : '已复制纯净无追踪链接', 'success');
      };
      body.querySelector('#bp-dl-clean-url')?.addEventListener('click', () => copyLink(false));
      body.querySelector('#bp-dl-time-url')?.addEventListener('click', () => copyLink(true));

      // 批量下载队列事件绑定
      const refreshBatchCount = () => {
        if (!activeGroup) return;
        const cnt = activeGroup.items.filter((it) => b.selectedIds.has(it.id)).length;
        const cntEl = body.querySelector('#bp-batch-count');
        if (cntEl) cntEl.textContent = `已选 ${cnt} / ${activeGroup.items.length} 集`;
        const startBtn = body.querySelector('#bp-batch-start');
        if (startBtn) {
          startBtn.textContent = `🚀 开始批量下载 (${cnt} 集)`;
          startBtn.disabled = cnt === 0 || dl.task.active;
        }
      };

      body.querySelector('#bp-batch-refresh')?.addEventListener('click', () => {
        dl.batch.loadError = '';
        dl.resolveBatchCatalog({ force: true });
      });
      body.querySelectorAll('[data-batch-group]').forEach((btn) => {
        btn.addEventListener('click', () => {
          b.activeGroupKey = btn.dataset.batchGroup;
          b.selectedIds = new Set();
          b.itemStates = {};
          const nextGroup = dl.getActiveBatchGroup();
          const cur = nextGroup?.items.find((it) => it.isCurrent) || nextGroup?.items[0];
          if (cur) b.selectedIds.add(cur.id);
          this.renderDownloadTab(body);
        });
      });
      body.querySelector('#bp-batch-all')?.addEventListener('click', () => {
        if (!activeGroup) return;
        activeGroup.items.forEach((it) => b.selectedIds.add(it.id));
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => { chk.checked = true; });
        refreshBatchCount();
      });
      body.querySelector('#bp-batch-none')?.addEventListener('click', () => {
        b.selectedIds.clear();
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => { chk.checked = false; });
        refreshBatchCount();
      });
      body.querySelector('#bp-batch-inv')?.addEventListener('click', () => {
        if (!activeGroup) return;
        activeGroup.items.forEach((it) => {
          if (b.selectedIds.has(it.id)) b.selectedIds.delete(it.id);
          else b.selectedIds.add(it.id);
        });
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => {
          chk.checked = b.selectedIds.has(chk.dataset.itemId);
        });
        refreshBatchCount();
      });
      body.querySelector('#bp-batch-after')?.addEventListener('click', () => {
        if (!activeGroup) return;
        const startIdx = Math.max(0, activeGroup.items.findIndex((it) => it.isCurrent));
        b.selectedIds.clear();
        activeGroup.items.slice(startIdx).forEach((it) => b.selectedIds.add(it.id));
        body.querySelectorAll('.bp-batch-chk').forEach((chk) => {
          chk.checked = b.selectedIds.has(chk.dataset.itemId);
        });
        refreshBatchCount();
      });
      body.querySelectorAll('.bp-batch-chk').forEach((chk) => {
        chk.addEventListener('change', (e) => {
          const id = e.target.dataset.itemId;
          if (e.target.checked) b.selectedIds.add(id);
          else b.selectedIds.delete(id);
          refreshBatchCount();
        });
      });
      body.querySelector('#bp-batch-mode')?.addEventListener('change', (e) => {
        b.mode = e.target.value;
        this.renderDownloadTab(body);
      });
      body.querySelector('#bp-batch-spec')?.addEventListener('change', (e) => {
        if (b.mode === 'audio') b.audioPref = e.target.value;
        else b.targetQn = e.target.value;
      });
      body.querySelector('#bp-batch-start')?.addEventListener('click', () => dl.startBatchDownload({ retryFailedOnly: false }));
      body.querySelector('#bp-batch-retry')?.addEventListener('click', () => dl.startBatchDownload({ retryFailedOnly: true }));
    },

    updateDownloadProgressDom() {
      if (!this.drawerOpen || this.activeTab !== 'download' || !this.shadow) return;
      const card = this.shadow.getElementById('bp-dl-progress-card');
      if (card) {
        const task = MediaDownloader.task;
        card.style.display = task.active ? 'block' : 'none';
        const stageEl = this.shadow.getElementById('bp-dl-stage');
        const pctEl = this.shadow.getElementById('bp-dl-pct');
        const barEl = this.shadow.getElementById('bp-dl-bar');
        const detailEl = this.shadow.getElementById('bp-dl-detail');
        if (stageEl) stageEl.textContent = task.stage;
        if (pctEl) pctEl.textContent = `${task.percent}%`;
        if (barEl) barEl.style.width = `${task.percent}%`;
        if (detailEl) detailEl.textContent = task.detail;
      }
      // 同步原地刷新批量队列各分集状态角标，不破坏滚动位置
      const states = MediaDownloader.batch.itemStates;
      this.shadow.querySelectorAll('[data-batch-status]').forEach((el) => {
        const st = states[el.dataset.batchStatus];
        const nextText = st?.text || '';
        if (el.textContent !== nextText) el.textContent = nextText;
        el.className = `bp-batch-status${st?.status === 'done' ? ' is-done' : (st?.status === 'error' || st?.status === 'cancelled') ? ' is-err' : st?.status === 'running' ? ' is-run' : ''}`;
        if (st?.error) el.title = st.error;
      });
    },

    // ---------- Tab 4: 圆角毛玻璃美化包 ----------
    renderBeautyTab(body) {
      const s = Store.getSettings();
      const presets = Object.values(GLASS_PRESETS);

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-toggle-row" style="padding:2px 0;">
            <div>
              <div class="bp-toggle-label" style="font-weight:700;">✨ 启用全站圆角毛玻璃美化包</div>
              <div class="bp-toggle-desc">重塑首页、播放页、评论区、顶栏与弹窗，全屏自动零圆角</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-glass-enabled" ${s.glassEnabled ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
        </div>

        <div class="bp-card" style="${s.glassEnabled ? '' : 'opacity:0.5; pointer-events:none;'}">
          <div class="bp-card-title">
            <span>🎨 主题氛围预设</span>
            <button class="bp-btn bp-btn-sm" id="bp-glass-reset">恢复默认</button>
          </div>
          <div class="bp-preset-grid">
            ${presets
              .map(
                (p) => `
              <button style="${s.glassPreset === p.id ? `border-color:${p.accent};background:${p.accentSoft}` : ''}" class="bp-preset-card ${s.glassPreset === p.id ? 'active' : ''}" data-preset="${p.id}">
                <div class="bp-preset-swatch" style="background:${p.swatch};"></div>
                <div style="min-width:0;">
                  <div class="bp-preset-name">${p.name}</div>
                  <div class="bp-preset-desc">${p.desc}</div>
                </div>
              </button>`
              )
              .join('')}
          </div>

          ${s.glassPreset === 'custom' ? `
            <div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--bp-border);">
              <div class="bp-row" style="margin-bottom:6px;">
                <input class="bp-input" id="bp-wall-url" placeholder="粘贴壁纸图片链接 (https://...)" value="${escapeHtml(s.glassWallpaperUrl?.startsWith('data:') ? '' : (s.glassWallpaperUrl || ''))}" style="flex:1;" />
                <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-wall-apply">应用</button>
              </div>
              <div class="bp-btn-group" style="margin-bottom:8px;">
                <label class="bp-btn bp-btn-sm" style="cursor:pointer;">
                  📁 上传本地壁纸
                  <input type="file" id="bp-wall-file" accept="image/*" style="display:none;" />
                </label>
                ${s.glassWallpaperUrl ? `<button class="bp-btn bp-btn-danger bp-btn-sm" id="bp-wall-clear">清除壁纸</button>` : ''}
              </div>
              <div class="bp-toggle-row" style="padding:4px 0 8px;">
                <span class="bp-toggle-label">壁纸上使用深色玻璃卡片</span>
                <label class="bp-switch">
                  <input type="checkbox" id="bp-wall-dark" ${s.glassDarkTone ? 'checked' : ''} />
                  <span class="bp-switch-slider"></span>
                </label>
              </div>
              <div class="bp-filter-row" style="margin-bottom:0;">
                <span>壁纸暗度</span>
                <input class="bp-slider" type="range" id="bp-wall-dim" min="0" max="75" value="${s.glassWallpaperDim}" />
                <span class="bp-muted" id="bp-wall-dim-v">${s.glassWallpaperDim}%</span>
              </div>
            </div>
          ` : ''}
        </div>

        <div class="bp-card" style="${s.glassEnabled ? '' : 'opacity:0.5; pointer-events:none;'}">
          <div class="bp-card-title"><span>💎 质感实时精调（滑动即刻预览）</span></div>
          <div class="bp-filter-row">
            <span>全局圆角</span>
            <input class="bp-slider" type="range" id="bp-g-radius" min="8" max="24" value="${Math.min(24, s.glassRadius)}" />
            <span class="bp-muted" id="bp-g-radius-v">${Math.min(24, s.glassRadius)}px</span>
          </div>
          <div class="bp-filter-row">
            <span>毛玻璃模糊</span>
            <input class="bp-slider" type="range" id="bp-g-blur" min="4" max="32" value="${s.glassBlur}" />
            <span class="bp-muted" id="bp-g-blur-v">${s.glassBlur}px</span>
          </div>
          <div class="bp-filter-row" style="margin-bottom:8px;">
            <span>卡片透明度</span>
            <input class="bp-slider" type="range" id="bp-g-op" min="35" max="92" value="${s.glassOpacity}" />
            <span class="bp-muted" id="bp-g-op-v">${s.glassOpacity}%</span>
          </div>

          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">✨ 视频卡片悬停微浮高光</div>
              <div class="bp-toggle-desc">鼠标移上封面时轻盈上浮并散发主题柔光</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-hover" ${s.glassHoverLift ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🌈 播放器柔光玻璃外框</div>
              <div class="bp-toggle-desc">非全屏状态下为播放器增加圆角发光边框</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-glow" ${s.glassPlayerGlow ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🌙 定时切换极夜液态</div>
              <div class="bp-toggle-desc">按本地时间切换，结束后恢复上方所选主题。建议先选浅色主题。</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-autonight" ${s.glassAutoNight ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
          <div class="bp-row" style="gap:8px;margin:8px 0;">
            <label for="bp-night-start">开始</label>
            <input type="time" class="bp-input" style="width:112px;color-scheme:dark" id="bp-night-start" value="${s.glassNightStart}" required />
            <label for="bp-night-end">结束</label>
            <input type="time" class="bp-input" style="width:112px;color-scheme:dark" id="bp-night-end" value="${s.glassNightEnd}" required />
          </div>
          <div class="bp-muted" id="bp-night-note" aria-live="polite"></div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">⚡ 渲染性能档位</div>
              <div class="bp-toggle-desc">老电脑或核显建议切「极简」或「均衡」</div>
            </div>
            <div class="bp-segment" style="grid-template-columns:repeat(3,1fr); width:168px;">
              <button class="bp-seg-btn ${s.glassPerfTier === 'minimal' ? 'active' : ''}" data-perf="minimal">极简</button>
              <button class="bp-seg-btn ${s.glassPerfTier === 'balanced' ? 'active' : ''}" data-perf="balanced">均衡</button>
              <button class="bp-seg-btn ${s.glassPerfTier === 'rich' ? 'active' : ''}" data-perf="rich">精致</button>
            </div>
          </div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🚫 仅在当前站点禁用美化</div>
              <div class="bp-toggle-desc">当前域名：${escapeHtml(location.hostname)}</div>
            </div>
            <label class="bp-switch">
              <input type="checkbox" id="bp-g-disable-host" ${ThemePack.isDisabledOnHost(s, location.hostname) ? 'checked' : ''} />
              <span class="bp-switch-slider"></span>
            </label>
          </div>
        </div>
      `;

      body.querySelector('#bp-glass-enabled')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassEnabled: e.target.checked });
        ThemePack.apply();
        this.renderBeautyTab(body);
        this.toast(e.target.checked ? '✨ 已开启圆角毛玻璃美化包' : '已关闭美化包，恢复 B 站原生样式', 'info');
      });

      body.querySelectorAll('.bp-preset-card').forEach((card) => {
        card.addEventListener('click', () => {
          const preset = card.dataset.preset;
          Store.saveSettings({ glassPreset: preset });
          ThemePack.apply();
          this.renderBeautyTab(body);
        });
      });

      body.querySelector('#bp-glass-reset')?.addEventListener('click', () => {
        Store.saveSettings({
          glassEnabled: true,
          glassPreset: DEFAULT_SETTINGS.glassPreset,
          glassAutoNight: DEFAULT_SETTINGS.glassAutoNight,
          glassNightStart: DEFAULT_SETTINGS.glassNightStart,
          glassNightEnd: DEFAULT_SETTINGS.glassNightEnd,
          glassDarkTone: false,
          glassRadius: 14,
          glassBlur: 20,
          glassOpacity: 76,
          glassHoverLift: true,
          glassPlayerGlow: false,
          glassWallpaperDim: 22,
        });
        ThemePack.apply();
        this.renderBeautyTab(body);
        this.toast('已恢复默认毛玻璃参数', 'info');
      });

      const bindLiveRange = (id, key, unit) => {
        const el = body.querySelector(`#${id}`);
        const valEl = body.querySelector(`#${id}-v`);
        el?.addEventListener('input', () => {
          const v = Number(el.value);
          if (valEl) valEl.textContent = `${v}${unit}`;
          Store.saveSettings({ [key]: v });
          ThemePack.apply();
        });
      };
      bindLiveRange('bp-g-radius', 'glassRadius', 'px');
      bindLiveRange('bp-g-blur', 'glassBlur', 'px');
      bindLiveRange('bp-g-op', 'glassOpacity', '%');
      bindLiveRange('bp-wall-dim', 'glassWallpaperDim', '%');

      body.querySelector('#bp-g-hover')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassHoverLift: e.target.checked });
        ThemePack.apply();
      });
      body.querySelector('#bp-g-glow')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassPlayerGlow: e.target.checked });
        ThemePack.apply();
      });
      const start = body.querySelector('#bp-night-start');
      const end = body.querySelector('#bp-night-end');
      const updateNote = () => {
        body.querySelector('#bp-night-note').textContent = start.value === end.value
          ? '起止时间相同，暂停自动切换。'
          : start.value > end.value ? '次日结束' : '当天结束';
      };
      updateNote();
      for (const field of [start, end]) {
        field.addEventListener('change', () => {
          if (!field.validity.valid || !field.value) {
            const saved = Store.getSettings();
            field.value = field === start ? saved.glassNightStart : saved.glassNightEnd;
          }
          updateNote();
          Store.saveSettings({ glassNightStart: start.value, glassNightEnd: end.value });
          ThemePack.apply();
        });
      }
      body.querySelector('#bp-g-autonight')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassAutoNight: e.target.checked });
        ThemePack.apply();
        this.toast(e.target.checked ? '🌙 已开启夜间自动极夜模式' : '已关闭夜间自动切换', 'info');
      });
      body.querySelectorAll('[data-perf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          Store.saveSettings({ glassPerfTier: btn.dataset.perf });
          ThemePack.apply();
          this.renderBeautyTab(body);
        });
      });
      body.querySelector('#bp-g-disable-host')?.addEventListener('change', (e) => {
        const curHost = location.hostname;
        const list = new Set(Store.getSettings().glassDisabledHosts || []);
        if (e.target.checked) list.add(curHost);
        else list.delete(curHost);
        Store.saveSettings({ glassDisabledHosts: Array.from(list) });
        ThemePack.apply();
        this.toast(e.target.checked ? `已在 ${curHost} 禁用美化` : `已在 ${curHost} 恢复美化`, 'info');
      });
      body.querySelector('#bp-wall-dark')?.addEventListener('change', (e) => {
        Store.saveSettings({ glassDarkTone: e.target.checked });
        ThemePack.apply();
      });

      body.querySelector('#bp-wall-apply')?.addEventListener('click', () => {
        const raw = body.querySelector('#bp-wall-url')?.value?.trim() || '';
        const safe = sanitizeCssUrl(raw);
        if (!safe) return this.toast('请输入有效的 http(s) 图片链接', 'warn');
        Store.saveSettings({ glassWallpaperUrl: safe, glassPreset: 'custom' });
        ThemePack.apply();
        this.renderBeautyTab(body);
        this.toast('🖼️ 自定义壁纸已生效！', 'success');
      });

      body.querySelector('#bp-wall-clear')?.addEventListener('click', () => {
        Store.saveSettings({ glassWallpaperUrl: '' });
        ThemePack.apply();
        this.renderBeautyTab(body);
      });

      body.querySelector('#bp-wall-file')?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const img = new Image();
          img.onload = () => {
            const maxW = 1920;
            let w = img.width;
            let h = img.height;
            if (w > maxW) {
              h = Math.round((h * maxW) / w);
              w = maxW;
            }
            const cv = document.createElement('canvas');
            cv.width = w;
            cv.height = h;
            cv.getContext('2d').drawImage(img, 0, 0, w, h);
            const dataUrl = cv.toDataURL('image/jpeg', 0.84);
            Store.saveSettings({ glassWallpaperUrl: dataUrl, glassPreset: 'custom' });
            ThemePack.apply();
            this.renderBeautyTab(body);
            this.toast('🖼️ 本地壁纸已保存并启用！', 'success');
          };
          img.onerror = () => this.toast('图片读取失败', 'error');
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    },

    // ---------- Tab 5: 更多 (放映室工具 + 增强净化设置) ----------
    renderMoreTab(body) {
      body.innerHTML = `
        <div class="bp-segment" style="margin-bottom:10px;">
          <button class="bp-seg-btn ${this.moreSubTab === 'lab' ? 'active' : ''}" data-sub="lab">🎬 放映室工具</button>
          <button class="bp-seg-btn ${this.moreSubTab === 'settings' ? 'active' : ''}" data-sub="settings">⚙️ 增强与净化</button>
        </div>
        <button class="bp-btn" style="width:100%;margin-bottom:10px" data-sub="discover">🧭 破茧探索 · 本机统计</button>
        <div id="bp-more-slot"></div>
      `;
      body.querySelectorAll('[data-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.moreSubTab = btn.dataset.sub;
          this.renderMoreTab(body);
        });
      });
      const slot = body.querySelector('#bp-more-slot');
      if (this.moreSubTab === 'lab') this.renderLabTab(slot);
      else if (this.moreSubTab === 'discover') this.renderDiscovery(slot);
      else this.renderSettingsTab(slot);
    },

    renderDiscovery(slot) {
      if (!Discovery.batch.length) Discovery.refresh();
      const prefs = Discovery.getPrefs();
      const liked = new Set(prefs.likedCategories);
      const disliked = new Set(prefs.dislikedCategories);
      slot.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title"><span>🧭 换个领域看看</span> <button class="bp-btn bp-btn-sm" id="bp-shuffle">换一批</button></div>
          <p class="bp-muted" style="margin:0 0 8px;">从本地题库随机抽取（自动避开近期重复），点击到 B 站搜索。</p>
          ${Discovery.batch.map(({ category, topic }) => `
            <div style="display:flex;align-items:center;gap:5px;margin:7px 0;">
              <a class="bp-btn bp-disc-link" style="flex:1;justify-content:space-between;text-decoration:none"
                 href="https://search.bilibili.com/all?keyword=${encodeURIComponent(topic)}" target="_blank" rel="noopener noreferrer">
                <span>${escapeHtml(category)} · ${escapeHtml(topic)}</span> ↗
              </a>
              <button class="bp-icon-btn bp-disc-like" data-cat="${escapeHtml(category)}" title="喜欢此领域（提高推荐权重）" style="width:26px;height:26px;font-size:12px;${liked.has(category) ? 'color:#86efac;background:rgba(34,197,94,0.18);' : ''}">👍</button>
              <button class="bp-icon-btn bp-disc-dislike" data-cat="${escapeHtml(category)}" title="不感兴趣（减少出现）" style="width:26px;height:26px;font-size:12px;${disliked.has(category) ? 'color:#fca5a5;background:rgba(239,68,68,0.18);' : ''}">👎</button>
            </div>`).join('')}
        </div>
        <div class="bp-card">
          <div class="bp-card-title"><span>✨ 自定义兴趣题库 (${prefs.customTopics.length})</span></div>
          <div class="bp-row" style="gap:5px;">
            <input class="bp-input" id="bp-disc-cat" placeholder="分类如: 摄影" style="width:88px;" />
            <input class="bp-input" id="bp-disc-topic" placeholder="话题如: 胶片冲洗" style="flex:1;" />
            <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-disc-add">+ 添加</button>
          </div>
          ${prefs.customTopics.length > 0 ? `
            <div class="bp-chips" style="margin-top:8px;">
              ${prefs.customTopics.map((it) => `
                <span class="bp-chip" style="padding:3px 8px;font-size:11px;">
                  <span>${escapeHtml(it.category)}·${escapeHtml(it.topic)}</span>
                  <span class="bp-chip-del bp-disc-del" data-topic="${escapeHtml(it.topic)}">×</span>
                </span>`).join('')}
            </div>` : ''}
        </div>
        <div class="bp-card">
          <div class="bp-card-title"><span>📊 本机统计</span> <button class="bp-btn bp-btn-sm" id="bp-clear-counts">清零</button></div>
          <p id="bp-counts" style="margin:0 0 6px;"></p>
          <p class="bp-muted" style="margin:0 0 8px;">仅统计面板使用情况，不上传，不区分账号。</p>
          <a class="bp-btn" id="bp-star" href="${PROJECT_URL}" target="_blank" rel="noopener noreferrer">⭐ 在 GitHub 支持项目</a>
        </div>`;
      const update = () => {
        const { days, opens, searches } = Discovery.usage();
        slot.querySelector('#bp-counts').textContent = `使用 ${days} 天 · 打开面板 ${opens} 次 · 探索点击 ${searches} 次`;
      };
      update();
      slot.querySelector('#bp-shuffle').onclick = () => {
        Discovery.refresh();
        this.renderDiscovery(slot);
      };
      slot.querySelectorAll('.bp-disc-link').forEach((link) => {
        link.onclick = () => { Discovery.record('searches'); update(); };
      });
      slot.querySelectorAll('.bp-disc-like').forEach((btn) => {
        btn.onclick = () => {
          const cat = btn.dataset.cat;
          Discovery.setFeedback(cat, liked.has(cat) ? 'none' : 'like');
          this.toast(liked.has(cat) ? `已取消偏好「${cat}」` : `👍 将多为你推荐「${cat}」`, 'info');
          this.renderDiscovery(slot);
        };
      });
      slot.querySelectorAll('.bp-disc-dislike').forEach((btn) => {
        btn.onclick = () => {
          const cat = btn.dataset.cat;
          Discovery.setFeedback(cat, disliked.has(cat) ? 'none' : 'dislike');
          this.toast(disliked.has(cat) ? `已恢复领域「${cat}」` : `👎 已降低「${cat}」出现频率`, 'info');
          this.renderDiscovery(slot);
        };
      });
      slot.querySelector('#bp-disc-add').onclick = () => {
        const cat = slot.querySelector('#bp-disc-cat').value;
        const topic = slot.querySelector('#bp-disc-topic').value;
        if (!Discovery.addCustomTopic(cat, topic)) return this.toast('请输入有效且不重复的话题', 'warn');
        this.toast(`已加入自定义话题：${topic}`, 'success');
        this.renderDiscovery(slot);
      };
      slot.querySelectorAll('.bp-disc-del').forEach((btn) => {
        btn.onclick = () => {
          Discovery.removeCustomTopic(btn.dataset.topic);
          this.renderDiscovery(slot);
        };
      });
      slot.querySelector('#bp-clear-counts').onclick = () => {
        GM_deleteValue('bp_local_usage');
        update();
      };
      slot.querySelector('#bp-star').onclick = () => GM_setValue('bp_star_prompt_seen', true);
    },

    // ---------- 子视图: 放映室工具箱 ----------
    renderLabTab(body) {
      const ab = PlayerEngine.abLoop;
      const vis = PlayerEngine.visual;
      const videoKey = UrlCleaner.getVideoKey();
      const bookmarks = Store.getBookmarks(videoKey);

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title">
            <span>📸 高清原画截图 & 实用工具</span>
            <span class="bp-muted"><span class="bp-kbd">Shift+S</span></span>
          </div>
          <div class="bp-btn-group">
            <button class="bp-btn bp-btn-primary" id="bp-shot-dl" style="flex:1;">📥 下载原图 PNG</button>
            <button class="bp-btn bp-btn-blue" id="bp-shot-copy" style="flex:1;">📋 复制到剪贴板</button>
          </div>
          <div class="bp-btn-group" style="margin-top:6px;">
            <button class="bp-btn bp-btn-sm" id="bp-pip-toggle">🖼️ 画中画 (PiP)</button>
            <button class="bp-btn bp-btn-sm" id="bp-copy-clean-url">🔗 纯净链接</button>
            <button class="bp-btn bp-btn-sm" id="bp-copy-time-url">⏱️ 带进度链接</button>
            <button class="bp-btn bp-btn-sm" id="bp-open-cover">🖼️ 提取封面</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔁 A-B 区间循环复读机</span>
            <span class="bp-muted">${ab.a !== null ? formatTime(ab.a) : '--:--'} → ${ab.b !== null ? formatTime(ab.b) : '--:--'}</span>
          </div>
          <div class="bp-btn-group">
            <button class="bp-btn bp-btn-sm" id="bp-ab-a">标记起点 A</button>
            <button class="bp-btn bp-btn-sm" id="bp-ab-b">标记终点 B</button>
            <button class="bp-btn bp-btn-sm ${ab.enabled ? 'bp-btn-primary' : ''}" id="bp-ab-toggle">${ab.enabled ? '循环中' : '开关'}</button>
            <button class="bp-btn bp-btn-sm" id="bp-ab-clear">清除</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔊 音量增强器 (最高 300%)</span>
            <span style="color:var(--bp-pink); font-weight:700;" id="bp-gain-val">${PlayerEngine.audioGain.level}%</span>
          </div>
          <div class="bp-row">
            <input class="bp-slider" type="range" id="bp-gain-slider" min="100" max="300" step="10" value="${PlayerEngine.audioGain.level}" />
            <button class="bp-btn bp-btn-sm" id="bp-gain-reset">100%</button>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🎨 画面变换与护眼滤镜</span>
            <button class="bp-btn bp-btn-sm" id="bp-vis-reset">一键还原</button>
          </div>
          <div class="bp-btn-group" style="margin-bottom:9px;">
            <button class="bp-btn bp-btn-sm ${vis.mirror ? 'bp-btn-primary' : ''}" id="bp-vis-mirror">🪞 水平镜像 ${vis.mirror ? '开' : '关'}</button>
            <button class="bp-btn bp-btn-sm ${vis.rotate ? 'bp-btn-blue' : ''}" id="bp-vis-rotate">🔄 旋转 90° (${vis.rotate}°)</button>
          </div>
          <div class="bp-filter-row">
            <span>亮度</span>
            <input class="bp-slider" type="range" id="bp-f-bri" min="40" max="180" value="${vis.brightness}" />
            <span class="bp-muted" id="bp-f-bri-v">${vis.brightness}%</span>
          </div>
          <div class="bp-filter-row">
            <span>对比度</span>
            <input class="bp-slider" type="range" id="bp-f-con" min="50" max="180" value="${vis.contrast}" />
            <span class="bp-muted" id="bp-f-con-v">${vis.contrast}%</span>
          </div>
          <div class="bp-filter-row">
            <span>饱和度</span>
            <input class="bp-slider" type="range" id="bp-f-sat" min="0" max="200" value="${vis.saturate}" />
            <span class="bp-muted" id="bp-f-sat-v">${vis.saturate}%</span>
          </div>
          <div class="bp-filter-row" style="margin-bottom:0;">
            <span>护眼暖光</span>
            <input class="bp-slider" type="range" id="bp-f-warm" min="0" max="55" value="${vis.warm}" />
            <span class="bp-muted" id="bp-f-warm-v">${vis.warm}%</span>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>📌 本视频时间书签 (${bookmarks.length})</span>
          </div>
          <div class="bp-row">
            <input class="bp-input" id="bp-bm-input" placeholder="输入笔记内容，标记当前时间点..." style="flex:1;" />
            <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-bm-add">+ 打点</button>
          </div>
          ${bookmarks.length > 0 ? `
            <div class="bp-bm-list">
              ${bookmarks
                .map(
                  (bm) => `
                <div class="bp-bm-item" data-time="${bm.time}">
                  <span class="bp-bm-time">${formatTime(bm.time)}</span>
                  <span class="bp-bm-note" title="${escapeHtml(bm.note)}">${escapeHtml(bm.note)}</span>
                  <button class="bp-icon-btn bp-bm-del" data-id="${escapeHtml(bm.id)}" style="width:20px;height:20px;font-size:11px;">✕</button>
                </div>`
                )
                .join('')}
            </div>
          ` : ''}
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>🔍 字幕文本搜索与空降</span>
            <button class="bp-btn bp-btn-sm" id="bp-sub-load">${SubtitleEngine.loading ? '加载中...' : '拉取字幕'}</button>
          </div>
          ${SubtitleEngine.error ? `<div class="bp-muted" style="margin-bottom:6px;color:#fcd34d;">${escapeHtml(SubtitleEngine.error)}</div>` : ''}
          ${SubtitleEngine.tracks.length > 0 && SubtitleEngine.key === videoKey ? `
            <div class="bp-row" style="margin-bottom:6px;gap:5px;">
              <select class="bp-select" id="bp-sub-track" style="max-width:128px;">
                ${SubtitleEngine.tracks.map((t, i) => `<option value="${i}" ${i === SubtitleEngine.activeIdx ? 'selected' : ''}>${escapeHtml(t.lan_doc || t.lan || `字幕${i + 1}`)}</option>`).join('')}
              </select>
              <input class="bp-input" id="bp-sub-query" placeholder="输入关键词定位台词..." value="${escapeHtml(SubtitleEngine.query)}" style="flex:1;" />
            </div>
            <div class="bp-bm-list" id="bp-sub-results"></div>
          ` : `<div class="bp-muted">点击「拉取字幕」即可搜索台词并一键空降时间点。</div>`}
        </div>
      `;

      // 截图 & 快捷工具
      body.querySelector('#bp-shot-dl')?.addEventListener('click', () => PlayerEngine.takeScreenshot({ copyToClipboard: false }));
      body.querySelector('#bp-shot-copy')?.addEventListener('click', () => PlayerEngine.takeScreenshot({ copyToClipboard: true }));

      const copyUrl = (withTime) => {
        const media = PlayerEngine.getMediaElement();
        const sec = withTime && media ? media.currentTime : null;
        const clean = UrlCleaner.clean(window.location.href, sec);
        if (typeof GM_setClipboard === 'function') GM_setClipboard(clean);
        else navigator.clipboard?.writeText(clean);
        this.toast(withTime ? `已复制带时间戳纯净链接 (${formatTime(sec || 0)})` : '已复制纯净无追踪链接', 'success');
      };
      body.querySelector('#bp-pip-toggle')?.addEventListener('click', () => PlayerEngine.togglePictureInPicture());
      body.querySelector('#bp-copy-clean-url')?.addEventListener('click', () => copyUrl(false));
      body.querySelector('#bp-copy-time-url')?.addEventListener('click', () => copyUrl(true));
      body.querySelector('#bp-open-cover')?.addEventListener('click', () => {
        const cover = PlayerEngine.getCoverUrl();
        if (!cover) return this.toast('当前页面未检测到高清封面地址', 'warn');
        window.open(cover, '_blank', 'noopener');
      });

      // A-B 循环
      body.querySelector('#bp-ab-a')?.addEventListener('click', () => PlayerEngine.setLoopPointA());
      body.querySelector('#bp-ab-b')?.addEventListener('click', () => PlayerEngine.setLoopPointB());
      body.querySelector('#bp-ab-toggle')?.addEventListener('click', () => PlayerEngine.toggleAbLoop());
      body.querySelector('#bp-ab-clear')?.addEventListener('click', () => PlayerEngine.clearAbLoop());

      // 音量增益
      const gainSlider = body.querySelector('#bp-gain-slider');
      const gainVal = body.querySelector('#bp-gain-val');
      gainSlider?.addEventListener('input', () => {
        const v = Number(gainSlider.value);
        gainVal.textContent = `${v}%`;
        PlayerEngine.setVolumeBoost(v);
      });
      body.querySelector('#bp-gain-reset')?.addEventListener('click', () => {
        gainSlider.value = '100';
        gainVal.textContent = '100%';
        PlayerEngine.setVolumeBoost(100);
      });

      // 画面变换与滤镜
      body.querySelector('#bp-vis-mirror')?.addEventListener('click', () => {
        PlayerEngine.visual.mirror = !PlayerEngine.visual.mirror;
        PlayerEngine.applyVisualTransform();
        this.renderLabTab(body);
      });
      body.querySelector('#bp-vis-rotate')?.addEventListener('click', () => {
        PlayerEngine.visual.rotate = (PlayerEngine.visual.rotate + 90) % 360;
        PlayerEngine.applyVisualTransform();
        this.renderLabTab(body);
      });
      body.querySelector('#bp-vis-reset')?.addEventListener('click', () => {
        PlayerEngine.resetVisual();
        this.renderLabTab(body);
      });

      const bindFilter = (id, key) => {
        const el = body.querySelector(`#${id}`);
        const label = body.querySelector(`#${id}-v`);
        el?.addEventListener('input', () => {
          PlayerEngine.visual[key] = Number(el.value);
          if (label) label.textContent = `${el.value}%`;
          PlayerEngine.applyVisualTransform();
        });
      };
      bindFilter('bp-f-bri', 'brightness');
      bindFilter('bp-f-con', 'contrast');
      bindFilter('bp-f-sat', 'saturate');
      bindFilter('bp-f-warm', 'warm');

      // 书签
      const addBm = () => {
        const inp = body.querySelector('#bp-bm-input');
        PlayerEngine.addBookmark(inp?.value || '');
        if (inp) inp.value = '';
        this.renderLabTab(body);
      };
      body.querySelector('#bp-bm-add')?.addEventListener('click', addBm);
      body.querySelector('#bp-bm-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addBm();
      });

      body.querySelectorAll('.bp-bm-item').forEach((item) => {
        item.addEventListener('click', (e) => {
          const del = e.target.closest('.bp-bm-del');
          if (del) {
            e.stopPropagation();
            const next = Store.getBookmarks(videoKey).filter((x) => x.id !== del.dataset.id);
            Store.saveBookmarks(videoKey, next);
            this.renderLabTab(body);
            return;
          }
          PlayerEngine.seekTo(parseFloat(item.dataset.time));
        });
      });

      // 字幕搜索与空降
      const renderSubResults = () => {
        const box = body.querySelector('#bp-sub-results');
        if (!box) return;
        const hits = SubtitleEngine.search(SubtitleEngine.query);
        if (hits.length === 0) {
          box.innerHTML = `<div class="bp-muted" style="padding:4px;">未匹配到相关台词</div>`;
          return;
        }
        box.innerHTML = hits
          .map(
            (c) => `
          <div class="bp-bm-item bp-sub-item" data-time="${c.from}">
            <span class="bp-bm-time">${formatTime(c.from)}</span>
            <span class="bp-bm-note" title="${escapeHtml(c.content)}">${escapeHtml(c.content)}</span>
          </div>`
          )
          .join('');
        box.querySelectorAll('.bp-sub-item').forEach((el) => {
          el.addEventListener('click', () => PlayerEngine.seekTo(parseFloat(el.dataset.time)));
        });
      };
      body.querySelector('#bp-sub-load')?.addEventListener('click', async () => {
        await SubtitleEngine.loadForCurrentVideo({ trackIdx: SubtitleEngine.activeIdx, force: true });
        this.renderLabTab(body);
      });
      body.querySelector('#bp-sub-track')?.addEventListener('change', async (e) => {
        await SubtitleEngine.loadForCurrentVideo({ trackIdx: Number(e.target.value) || 0, force: false });
        this.renderLabTab(body);
      });
      body.querySelector('#bp-sub-query')?.addEventListener('input', (e) => {
        SubtitleEngine.query = e.target.value;
        renderSubResults();
      });
      renderSubResults();
    },

    // ---------- Tab 4: 增强与净化设置 ----------
    renderSettingsTab(body) {
      const s = Store.getSettings();

      const toggleRow = (id, title, desc, checked) => `
        <div class="bp-toggle-row">
          <div>
            <div class="bp-toggle-label">${title}</div>
            <div class="bp-toggle-desc">${desc}</div>
          </div>
          <label class="bp-switch">
            <input type="checkbox" id="${id}" ${checked ? 'checked' : ''} />
            <span class="bp-switch-slider"></span>
          </label>
        </div>
      `;

      body.innerHTML = `
        <div class="bp-card">
          <div class="bp-card-title"><span>📺 播放与界面偏好</span></div>
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">打开视频自动切换画面模式</div>
              <div class="bp-toggle-desc">省去每次手动点宽屏或网页全屏</div>
            </div>
            <select class="bp-select" id="bp-set-screen">
              <option value="none" ${s.autoScreenMode === 'none' ? 'selected' : ''}>默认不改</option>
              <option value="wide" ${s.autoScreenMode === 'wide' ? 'selected' : ''}>自动宽屏</option>
              <option value="web" ${s.autoScreenMode === 'web' ? 'selected' : ''}>自动网页全屏</option>
            </select>
          </div>
          ${toggleRow('bp-set-protect-logout', '🛡️ 保护官方退出按钮', '点击 B 站原生「退出登录」时提醒，防止服务端注销已存账号', s.protectNativeLogout)}
          ${toggleRow('bp-set-auto-capture', '💾 自动同步当前账号', '打开 B 站时自动保存/更新当前已登录账号凭证', s.autoCaptureAccount)}
          ${toggleRow('bp-set-native-rate', '⚡ 注入 B 站原生倍速菜单', '将自定义倍速直接显示在播放器右下角倍速列表中', s.injectNativeRateMenu)}
          ${toggleRow('bp-set-auto-quality', '📺 自动选择最高可用画质', '打开视频自动切换当前账号权限内的最高清晰度', s.autoBestQuality)}
          <div class="bp-toggle-row">
            <div>
              <div class="bp-toggle-label">🔊 播放器滚轮调节音量</div>
              <div class="bp-toggle-desc">默认仅全屏与网页全屏生效，普通/宽屏模式正常下滑看评论区</div>
            </div>
            <select class="bp-select" id="bp-set-wheel-mode">
              <option value="fullscreen" ${(s.wheelVolume && s.wheelVolumeFullOnly !== false) ? 'selected' : ''}>仅全屏 / 网页全屏</option>
              <option value="always" ${(s.wheelVolume && s.wheelVolumeFullOnly === false) ? 'selected' : ''}>所有模式均生效</option>
              <option value="off" ${!s.wheelVolume ? 'selected' : ''}>关闭</option>
            </select>
          </div>
          ${toggleRow('bp-set-hide-fullscreen', '全屏时隐藏悬浮胶囊', '支持全屏和网页全屏，退出后恢复原设置', s.hidePillFullscreen)}
          ${toggleRow('bp-set-dock', '🧲 悬浮胶囊闲置半透明贴边', '减少对屏幕右侧内容的视觉占用', s.autoDockPill)}
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>💾 配置备份与迁移（不含账号 Cookie）</span></div>
          <div class="bp-btn-group" style="margin-bottom:6px;">
            <button class="bp-btn bp-btn-blue bp-btn-sm" id="bp-cfg-export" style="flex:1;">📤 导出配置 JSON</button>
            <button class="bp-btn bp-btn-sm" id="bp-cfg-toggle-import" style="flex:1;">📥 导入配置 JSON</button>
          </div>
          <div id="bp-cfg-import-box" style="display:none;margin-top:6px;">
            <textarea class="bp-textarea" id="bp-cfg-import-text" placeholder="粘贴导出的 BiliPulse 配置 JSON..."></textarea>
            <div class="bp-btn-group" style="margin-top:6px;justify-content:flex-end;">
              <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-cfg-import-apply">确认导入并生效</button>
            </div>
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>🧹 页面纯净模式</span></div>
          ${toggleRow('bp-set-home-carousel', '隐藏首页大轮播', '用原生推荐视频填满左侧空间，保留顶部横幅和换一换', s.hideHomeCarousel)}
          ${toggleRow('bp-set-home-ads', '屏蔽首页推广', '隐藏信息流广告卡片和右侧工具栏的活动浮标', s.hideHomeAds)}
          ${toggleRow('bp-set-right-promo', '隐藏播放页右侧活动/推广横幅', '专注评论区与推荐视频', s.hideRightPromo)}
          ${toggleRow('bp-set-dl-tip', '隐藏下载客户端提示条', '清理顶栏和底部诱导下载弹窗', s.hideDownloadTip)}
          ${toggleRow('bp-set-end-overlay', '屏蔽播完遮挡推荐弹窗', '片尾不弹出推荐浮层挡画面', s.hideEndOverlay)}
          ${toggleRow('bp-set-close-login', '自动关闭催登录弹窗', '游客模式浏览时自动关掉登录遮罩', s.autoCloseLoginModal)}
        </div>

        <div class="bp-card">
          <div class="bp-card-title"><span>🚫 首页与搜索关键词 / UP 主屏蔽</span></div>
          <div class="bp-row" style="margin-bottom:6px;gap:5px;">
            <input class="bp-input" id="bp-kw-input" placeholder="输入关键词、up:UP名 或 /正则/i..." style="flex:1;" />
            <button class="bp-btn bp-btn-primary bp-btn-sm" id="bp-kw-add">+ 添加</button>
          </div>
          <div class="bp-chip-grid" id="bp-kw-list">
            ${(s.filterKeywords || []).length > 0
              ? (s.filterKeywords || []).map((kw) => `
                <span class="bp-chip" style="padding:3px 8px;display:inline-flex;align-items:center;gap:4px;">
                  <span>${escapeHtml(kw)}</span>
                  <button class="bp-chip-del" data-kw="${escapeHtml(kw)}" title="移除规则">×</button>
                </span>`).join('')
              : `<span class="bp-muted">暂无屏蔽词，支持普通词、<code>up:作者名</code>、<code>/正则/i</code></span>`
            }
          </div>
        </div>

        <div class="bp-card">
          <div class="bp-card-title">
            <span>⌨️ 快捷键自定义与冲突检测</span>
            <button class="bp-btn bp-btn-sm" id="bp-hk-reset">恢复默认</button>
          </div>
          ${(() => {
            const conflicts = HotkeyUtils.detectConflicts(s.hotkeys, s.sprintKey);
            if (!conflicts.length) return '';
            const msgs = conflicts.map((c) => {
              const names = c.actions.map((a) => HotkeyUtils.ACTION_LABELS[a] || a).join(' / ');
              return `<b>${escapeHtml(HotkeyUtils.formatLabel(c.combo))}</b> 冲突：${escapeHtml(names)}`;
            });
            return `<div class="bp-alert" style="margin-bottom:8px;">⚠️ ${msgs.join('<br/>')}</div>`;
          })()}
          <div style="display:grid; grid-template-columns: 1fr; gap:5px; font-size:11.5px; color:#d1d5db;">
            ${Object.keys(DEFAULT_HOTKEYS).map((action) => `
              <div class="bp-row" style="padding:3px 0; gap:6px;">
                <span style="flex:1;">${escapeHtml(HotkeyUtils.ACTION_LABELS[action] || action)}</span>
                <button class="bp-btn bp-btn-sm bp-hk-rec" data-action="${action}" style="min-width:86px; font-family:monospace;">${escapeHtml(HotkeyUtils.formatLabel(s.hotkeys?.[action] || ''))}</button>
                <button class="bp-icon-btn bp-hk-clear" data-action="${action}" title="清除绑定" style="width:22px;height:22px;font-size:11px;">✕</button>
              </div>
            `).join('')}
          </div>
          <div class="bp-muted" style="margin-top:6px;">
            保留键：<span class="bp-kbd">Alt+1~9</span> 秒切第 1~9 个账号 · <span class="bp-kbd">长按 ${escapeHtml(HotkeyUtils.formatLabel(s.sprintKey))}</span> 冲刺倍速（在「倍速」页设置）。点击键位按钮后按下新组合键即可录入，<code>Esc</code> 取消。
          </div>
        </div>
      `;

      body.querySelector('#bp-set-screen')?.addEventListener('change', (e) => {
        Store.saveSettings({ autoScreenMode: e.target.value });
        PlayerEngine.autoScreenDoneForUrl = '';
        PlayerEngine.applyAutoScreenMode();
      });

      const bindToggle = (id, key, onChange) => {
        body.querySelector(`#${id}`)?.addEventListener('change', (e) => {
          Store.saveSettings({ [key]: e.target.checked });
          onChange?.(e.target.checked);
        });
      };

      bindToggle('bp-set-protect-logout', 'protectNativeLogout');
      bindToggle('bp-set-auto-capture', 'autoCaptureAccount');
      bindToggle('bp-set-native-rate', 'injectNativeRateMenu', () => {
        PageEnhancer.apply();
        PlayerEngine.injectNativeRateMenu();
      });
      bindToggle('bp-set-auto-quality', 'autoBestQuality', () => {
        PlayerEngine.autoQualityDoneForUrl = '';
        PlayerEngine.applyAutoBestQuality();
      });
      body.querySelector('#bp-set-wheel-mode')?.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'fullscreen') Store.saveSettings({ wheelVolume: true, wheelVolumeFullOnly: true });
        else if (val === 'always') Store.saveSettings({ wheelVolume: true, wheelVolumeFullOnly: false });
        else Store.saveSettings({ wheelVolume: false });
      });
      bindToggle('bp-set-hide-fullscreen', 'hidePillFullscreen', () => this.syncPillVisibility());
      bindToggle('bp-set-dock', 'autoDockPill', () => this.updatePill());

      body.querySelector('#bp-cfg-export')?.addEventListener('click', () => {
        const text = JSON.stringify(Store.exportAllConfig(), null, 2);
        if (typeof GM_setClipboard === 'function') GM_setClipboard(text);
        else navigator.clipboard?.writeText(text);
        this.toast('📤 已复制配置 JSON 到剪贴板（不含账号 Cookie）', 'success');
      });
      body.querySelector('#bp-cfg-toggle-import')?.addEventListener('click', () => {
        const box = body.querySelector('#bp-cfg-import-box');
        if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
      });
      body.querySelector('#bp-cfg-import-apply')?.addEventListener('click', () => {
        const text = body.querySelector('#bp-cfg-import-text')?.value?.trim() || '';
        const res = Store.importAllConfig(text);
        if (!res.ok) return this.toast(res.error, 'error');
        PageEnhancer.apply();
        ThemePack.apply();
        PlayerEngine.injectNativeRateMenu();
        this.refreshAll();
        this.toast(`✅ 已成功导入：${res.summary}`, 'success');
      });
      bindToggle('bp-set-home-carousel', 'hideHomeCarousel', () => PageEnhancer.apply());
      bindToggle('bp-set-home-ads', 'hideHomeAds', () => PageEnhancer.apply());
      bindToggle('bp-set-right-promo', 'hideRightPromo', () => PageEnhancer.apply());
      bindToggle('bp-set-dl-tip', 'hideDownloadTip', () => PageEnhancer.apply());
      bindToggle('bp-set-end-overlay', 'hideEndOverlay', () => PageEnhancer.apply());
      bindToggle('bp-set-close-login', 'autoCloseLoginModal', () => PageEnhancer.apply());

      // 首页与搜索关键词 / UP 主屏蔽
      const addKw = () => {
        const inp = body.querySelector('#bp-kw-input');
        const val = (inp?.value || '').trim();
        if (!val) return;
        const cur = Store.getSettings().filterKeywords || [];
        const next = PageEnhancer.normalizeKeywords([...cur, val]);
        Store.saveSettings({ filterKeywords: next });
        PageEnhancer.applyKeywordFilter(document);
        this.renderSettingsTab(body);
        this.toast(`🚫 已添加屏蔽规则：${val}`, 'success');
      };
      body.querySelector('#bp-kw-add')?.addEventListener('click', addKw);
      body.querySelector('#bp-kw-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addKw();
      });
      body.querySelectorAll('#bp-kw-list .bp-chip-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.dataset.kw;
          const next = (Store.getSettings().filterKeywords || []).filter((k) => k !== target);
          Store.saveSettings({ filterKeywords: next });
          PageEnhancer.applyKeywordFilter(document);
          this.renderSettingsTab(body);
        });
      });

      // 自定义快捷键与冲突检测
      body.querySelector('#bp-hk-reset')?.addEventListener('click', () => {
        Store.saveSettings({ hotkeys: { ...DEFAULT_HOTKEYS } });
        this.renderSettingsTab(body);
        this.toast('⌨️ 已恢复默认快捷键', 'info');
      });
      body.querySelectorAll('.bp-hk-clear').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.action;
          const next = { ...(Store.getSettings().hotkeys || DEFAULT_HOTKEYS), [action]: '' };
          Store.saveSettings({ hotkeys: next });
          this.renderSettingsTab(body);
        });
      });
      body.querySelectorAll('.bp-hk-rec').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.action;
          btn.textContent = '按下按键...';
          btn.classList.add('bp-btn-primary');
          const onKey = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (ev.code === 'Escape') {
              document.removeEventListener('keydown', onKey, true);
              this.renderSettingsTab(body);
              return;
            }
            if (ev.code === 'Backspace' || ev.code === 'Delete') {
              document.removeEventListener('keydown', onKey, true);
              const next = { ...(Store.getSettings().hotkeys || DEFAULT_HOTKEYS), [action]: '' };
              Store.saveSettings({ hotkeys: next });
              this.renderSettingsTab(body);
              return;
            }
            const combo = HotkeyUtils.fromKeyboardEvent(ev);
            if (!combo) return;
            document.removeEventListener('keydown', onKey, true);
            const next = { ...(Store.getSettings().hotkeys || DEFAULT_HOTKEYS), [action]: combo };
            Store.saveSettings({ hotkeys: next });
            const conflicts = HotkeyUtils.detectConflicts(next, Store.getSettings().sprintKey);
            this.renderSettingsTab(body);
            if (conflicts.length > 0) {
              this.toast(`⚠️ 快捷键 ${HotkeyUtils.formatLabel(combo)} 存在冲突，请在面板中调整`, 'warn');
            } else {
              this.toast(`⌨️ 已绑定：${HotkeyUtils.formatLabel(combo)}`, 'success');
            }
          };
          document.addEventListener('keydown', onKey, true);
        });
      });
    },
  };
