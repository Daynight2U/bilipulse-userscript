  // ============================================================================
  // 9.1 Shadow DOM 样式表 (UI_STYLES)
  // ============================================================================
  const UI_STYLES = `
        :host {
          --bp-pink: #fb7299;
          --bp-pink-hover: #ff85a7;
          --bp-blue: #00aeec;
          --bp-bg: rgba(20, 22, 28, 0.92);
          --bp-surface: rgba(255, 255, 255, 0.06);
          --bp-surface-hover: rgba(255, 255, 255, 0.11);
          --bp-border: rgba(255, 255, 255, 0.12);
          --bp-text: #f3f4f6;
          --bp-muted: #9ca3af;
          --bp-green: #22c55e;
          --bp-amber: #f59e0b;
          --bp-red: #ef4444;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
          font-size: 13px;
          color: var(--bp-text);
          box-sizing: border-box;
        }
        *, *::before, *::after { box-sizing: border-box; }

        /* 悬浮胶囊（自动随美化包适配亮色水晶 / 暗色曜石毛玻璃） */
        .bp-pill {
          position: fixed;
          right: 16px;
          bottom: 92px;
          pointer-events: auto;
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 5px 11px 5px 6px;
          border-radius: 999px;
          background: rgba(18, 22, 34, 0.78);
          backdrop-filter: blur(18px) saturate(170%);
          -webkit-backdrop-filter: blur(18px) saturate(170%);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 8px 24px -4px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 255, 255, 0.10);
          cursor: pointer;
          user-select: none;
          transition: transform 0.2s ease, opacity 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
          color: #f3f4f6;
        }
        .bp-pill.light {
          background: rgba(255, 255, 255, 0.76);
          border: 1px solid rgba(15, 23, 42, 0.09);
          box-shadow: 0 6px 20px -4px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.92);
          color: #1e293b;
        }
        .bp-pill.light .bp-pill-count {
          color: #475569;
        }
        .bp-pill.light .bp-pill-avatar {
          border-color: rgba(15, 23, 42, 0.12);
        }
        .bp-pill:hover {
          transform: translateY(-1px) scale(1.02);
          border-color: rgba(251, 114, 153, 0.55);
          box-shadow: 0 10px 26px -4px rgba(15, 23, 42, 0.22);
        }
        .bp-pill.docked {
          opacity: 0.55;
          transform: translateX(48%);
        }
        .bp-pill.docked:hover {
          opacity: 1;
          transform: translateX(0);
        }
        .bp-pill.hidden {
          display: none;
        }
        .bp-pill-avatar {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          object-fit: cover;
          background: linear-gradient(135deg, var(--bp-pink), var(--bp-blue));
          border: 1.5px solid rgba(255,255,255,0.35);
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          font-size: 11px;
          overflow: hidden;
          flex-shrink: 0;
        }
        .bp-pill-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .bp-pill-meta {
          display: flex;
          align-items: center;
          gap: 6px;
          font-variant-numeric: tabular-nums;
        }
        .bp-pill-speed {
          font-weight: 700;
          font-size: 12px;
          color: #fff;
          background: linear-gradient(135deg, var(--bp-pink), #f43f5e);
          padding: 2px 7px;
          border-radius: 999px;
          line-height: 1.3;
        }
        .bp-pill-count {
          font-size: 11px;
          color: #d1d5db;
        }

        /* 主抽屉面板 */
        .bp-drawer {
          position: fixed;
          top: 56px;
          right: 16px;
          width: 404px;
          max-width: calc(100vw - 24px);
          max-height: calc(100vh - 76px);
          pointer-events: auto;
          background: var(--bp-bg);
          backdrop-filter: blur(var(--bp-panel-blur, 20px)) saturate(165%);
          -webkit-backdrop-filter: blur(var(--bp-panel-blur, 20px)) saturate(165%);
          border: 1px solid var(--bp-border);
          border-radius: var(--bp-panel-r, 16px);
          box-shadow: 0 22px 64px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.1);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          opacity: 0;
          transform: translateY(-8px) scale(0.98);
          visibility: hidden;
          transition: opacity 0.18s ease, transform 0.2s cubic-bezier(0.2, 0.9, 0.3, 1), visibility 0.18s;
        }
        .bp-drawer.open {
          opacity: 1;
          transform: translateY(0) scale(1);
          visibility: visible;
        }

        .bp-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 14px 10px;
          border-bottom: 1px solid var(--bp-border);
          background: linear-gradient(180deg, rgba(251, 114, 153, 0.12), transparent);
        }
        .bp-brand {
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 700;
          font-size: 14px;
          letter-spacing: 0.2px;
        }
        .bp-brand-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: linear-gradient(135deg, var(--bp-pink), var(--bp-blue));
          box-shadow: 0 0 10px var(--bp-pink);
        }
        .bp-brand-ver {
          font-size: 10px;
          font-weight: 600;
          color: var(--bp-pink);
          background: rgba(251, 114, 153, 0.16);
          padding: 1px 6px;
          border-radius: 999px;
        }
        .bp-icon-btn {
          background: transparent;
          border: none;
          color: var(--bp-muted);
          width: 28px;
          height: 28px;
          border-radius: 8px;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 15px;
          transition: background 0.15s, color 0.15s;
        }
        .bp-icon-btn:hover {
          background: var(--bp-surface-hover);
          color: #fff;
        }

        /* 导航 Tab */
        .bp-tabs {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 3px;
          padding: 7px 8px;
          border-bottom: 1px solid var(--bp-border);
          background: rgba(0, 0, 0, 0.18);
        }
        .bp-tab {
          background: transparent;
          border: none;
          color: var(--bp-muted);
          padding: 7px 2px;
          border-radius: 9px;
          cursor: pointer;
          font-size: 11.5px;
          font-weight: 600;
          transition: all 0.15s;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 3px;
          white-space: nowrap;
        }
        .bp-tab:hover {
          color: #fff;
          background: var(--bp-surface);
        }
        .bp-tab.active {
          color: #fff;
          background: linear-gradient(135deg, rgba(251, 114, 153, 0.9), rgba(244, 63, 94, 0.85));
          box-shadow: 0 4px 12px rgba(251, 114, 153, 0.28);
        }

        /* 内容区 */
        .bp-body {
          padding: 12px 14px 14px;
          overflow-y: auto;
          flex: 1;
          scrollbar-width: thin;
          scrollbar-color: rgba(255,255,255,0.2) transparent;
        }
        .bp-body::-webkit-scrollbar { width: 5px; }
        .bp-body::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.2);
          border-radius: 99px;
        }

        .bp-card {
          background: var(--bp-surface);
          border: 1px solid var(--bp-border);
          border-radius: 12px;
          padding: 11px 12px;
          margin-bottom: 10px;
        }
        .bp-card-title {
          font-size: 12px;
          font-weight: 700;
          color: #e5e7eb;
          margin-bottom: 8px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .bp-btn {
          border: 1px solid var(--bp-border);
          background: var(--bp-surface);
          color: #f3f4f6;
          padding: 6px 11px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
        }
        .bp-btn:hover {
          background: var(--bp-surface-hover);
          border-color: rgba(255,255,255,0.24);
        }
        .bp-btn-primary {
          background: linear-gradient(135deg, var(--bp-pink), #f43f5e);
          border-color: transparent;
          color: #fff;
        }
        .bp-btn-primary:hover {
          background: linear-gradient(135deg, var(--bp-pink-hover), #fb7185);
        }
        .bp-btn-blue {
          background: rgba(0, 174, 236, 0.18);
          border-color: rgba(0, 174, 236, 0.45);
          color: #7dd3fc;
        }
        .bp-btn-blue:hover {
          background: rgba(0, 174, 236, 0.3);
          color: #fff;
        }
        .bp-btn-danger {
          background: rgba(239, 68, 68, 0.16);
          border-color: rgba(239, 68, 68, 0.4);
          color: #fca5a5;
        }
        .bp-btn-danger:hover {
          background: rgba(239, 68, 68, 0.3);
          color: #fff;
        }
        .bp-btn-sm {
          padding: 4px 8px;
          font-size: 11px;
          border-radius: 7px;
        }

        .bp-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .bp-btn-group {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        /* 分段选择 */
        .bp-segment {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 4px;
          background: rgba(0, 0, 0, 0.3);
          padding: 3px;
          border-radius: 9px;
          border: 1px solid var(--bp-border);
        }
        .bp-seg-btn {
          border: none;
          background: transparent;
          color: var(--bp-muted);
          padding: 6px 8px;
          border-radius: 7px;
          font-size: 11.5px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s;
        }
        .bp-seg-btn.active {
          background: rgba(0, 174, 236, 0.24);
          color: #e0f2fe;
          box-shadow: 0 0 0 1px rgba(0, 174, 236, 0.5) inset;
        }

        /* 账号卡片 */
        .bp-acc-list {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .bp-acc-item {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 9px 10px;
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid rgba(255, 255, 255, 0.08);
          cursor: pointer;
          transition: all 0.16s;
          position: relative;
        }
        .bp-acc-item:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: rgba(251, 114, 153, 0.45);
        }
        .bp-acc-item.active {
          background: linear-gradient(135deg, rgba(251, 114, 153, 0.18), rgba(0, 174, 236, 0.12));
          border-color: var(--bp-pink);
          box-shadow: 0 4px 16px rgba(251, 114, 153, 0.14);
        }
        .bp-acc-avatar {
          width: 38px;
          height: 38px;
          border-radius: 50%;
          object-fit: cover;
          background: rgba(255,255,255,0.1);
          flex-shrink: 0;
          border: 2px solid rgba(255,255,255,0.15);
        }
        .bp-acc-item.active .bp-acc-avatar {
          border-color: var(--bp-pink);
        }
        .bp-acc-info {
          flex: 1;
          min-width: 0;
        }
        .bp-acc-name-row {
          display: flex;
          align-items: center;
          gap: 5px;
          margin-bottom: 3px;
        }
        .bp-acc-name {
          font-weight: 700;
          font-size: 13px;
          color: #fff;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .bp-badge {
          font-size: 10px;
          font-weight: 700;
          padding: 1px 5px;
          border-radius: 5px;
          flex-shrink: 0;
        }
        .bp-badge-vip {
          background: linear-gradient(135deg, #fb7299, #ec4899);
          color: #fff;
        }
        .bp-badge-lv {
          background: rgba(0, 174, 236, 0.22);
          color: #7dd3fc;
        }
        .bp-badge-active {
          background: rgba(34, 197, 94, 0.22);
          color: #86efac;
        }
        .bp-badge-expired {
          background: rgba(239, 68, 68, 0.25);
          color: #fca5a5;
        }
        .bp-badge-key {
          background: rgba(255, 255, 255, 0.08);
          color: var(--bp-muted);
          font-family: ui-monospace, SFMono-Regular, monospace;
        }
        .bp-acc-sub {
          font-size: 11px;
          color: var(--bp-muted);
          display: flex;
          align-items: center;
          gap: 8px;
          font-variant-numeric: tabular-nums;
        }
        .bp-acc-actions {
          display: flex;
          align-items: center;
          gap: 2px;
        }

        /* 二维码区 */
        .bp-qr-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          padding: 12px;
          border-radius: 12px;
          background: rgba(0, 0, 0, 0.34);
          border: 1px solid rgba(0, 174, 236, 0.35);
          margin-bottom: 10px;
        }
        .bp-qr-canvas-wrap {
          background: #fff;
          padding: 8px;
          border-radius: 12px;
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
          line-height: 0;
        }
        .bp-qr-status {
          font-size: 12px;
          text-align: center;
          color: #e5e7eb;
          line-height: 1.4;
        }
        .bp-qr-status.scanned { color: #86efac; font-weight: 700; }
        .bp-qr-status.expired { color: #fca5a5; }

        /* 倍速大字与滑块 */
        .bp-speed-hero {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 10px;
        }
        .bp-speed-readout {
          font-size: 32px;
          font-weight: 800;
          letter-spacing: -0.5px;
          font-variant-numeric: tabular-nums;
          background: linear-gradient(135deg, #fff 30%, var(--bp-pink));
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        .bp-slider {
          width: 100%;
          accent-color: var(--bp-pink);
          cursor: pointer;
          height: 6px;
        }
        .bp-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-top: 8px;
        }
        .bp-chip {
          position: relative;
          border: 1px solid var(--bp-border);
          background: rgba(255, 255, 255, 0.05);
          color: #e5e7eb;
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 12px;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          cursor: pointer;
          transition: all 0.14s;
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }
        .bp-chip:hover {
          background: rgba(255, 255, 255, 0.12);
          border-color: var(--bp-pink);
        }
        .bp-chip.active {
          background: var(--bp-pink);
          border-color: var(--bp-pink);
          color: #fff;
        }
        .bp-chip-del {
          font-size: 11px;
          opacity: 0.6;
          margin-left: 2px;
        }
        .bp-chip-del:hover {
          opacity: 1;
          color: #fecdd3;
        }

        /* 表单元素 */
        .bp-input, .bp-select, .bp-textarea {
          background: rgba(0, 0, 0, 0.34);
          border: 1px solid var(--bp-border);
          color: #fff;
          border-radius: 8px;
          padding: 6px 9px;
          font-size: 12px;
          outline: none;
          font-family: inherit;
        }
        .bp-input:focus, .bp-select:focus, .bp-textarea:focus {
          border-color: var(--bp-blue);
        }
        .bp-textarea {
          width: 100%;
          min-height: 68px;
          resize: vertical;
        }

        /* 开关项 */
        .bp-toggle-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 7px 0;
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          gap: 10px;
        }
        .bp-toggle-row:last-child { border-bottom: none; padding-bottom: 0; }
        .bp-toggle-label {
          font-size: 12.5px;
          color: #e5e7eb;
        }
        .bp-toggle-desc {
          font-size: 11px;
          color: var(--bp-muted);
          margin-top: 2px;
        }
        .bp-switch {
          position: relative;
          width: 36px;
          height: 20px;
          flex-shrink: 0;
        }
        .bp-switch input {
          opacity: 0;
          width: 0;
          height: 0;
        }
        .bp-switch-slider {
          position: absolute;
          inset: 0;
          background: rgba(255, 255, 255, 0.16);
          border-radius: 99px;
          cursor: pointer;
          transition: 0.18s;
        }
        .bp-switch-slider::before {
          content: "";
          position: absolute;
          width: 14px;
          height: 14px;
          left: 3px;
          top: 3px;
          background: #fff;
          border-radius: 50%;
          transition: 0.18s;
        }
        .bp-switch input:checked + .bp-switch-slider {
          background: var(--bp-pink);
        }
        .bp-switch input:checked + .bp-switch-slider::before {
          transform: translateX(16px);
        }

        /* 书签列表 */
        .bp-bm-list {
          display: flex;
          flex-direction: column;
          gap: 5px;
          max-height: 140px;
          overflow-y: auto;
          margin-top: 8px;
        }
        .bp-bm-item {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 5px 8px;
          border-radius: 7px;
          background: rgba(255, 255, 255, 0.04);
          cursor: pointer;
          font-size: 12px;
        }
        .bp-bm-item:hover { background: rgba(0, 174, 236, 0.18); }
        .bp-bm-time {
          color: var(--bp-blue);
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }
        .bp-bm-note {
          flex: 1;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        /* 提示胶囊 Toast & OSD */
        .bp-toast-stack {
          position: fixed;
          top: 20px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          pointer-events: none;
          z-index: 2147483645;
        }
        .bp-toast {
          padding: 9px 16px;
          border-radius: 10px;
          background: rgba(17, 24, 39, 0.94);
          border: 1px solid rgba(255, 255, 255, 0.14);
          color: #fff;
          font-size: 12.5px;
          font-weight: 600;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.42);
          backdrop-filter: blur(12px);
          animation: bpFadeIn 0.18s ease;
        }
        .bp-toast.success { border-color: rgba(34, 197, 94, 0.6); color: #dcfce7; }
        .bp-toast.warn { border-color: rgba(245, 158, 11, 0.6); color: #fef3c7; }
        .bp-toast.error { border-color: rgba(239, 68, 68, 0.65); color: #fee2e2; }

        .bp-osd {
          position: fixed;
          top: 14%;
          left: 50%;
          transform: translateX(-50%) scale(0.95);
          padding: 8px 18px;
          border-radius: 999px;
          background: rgba(15, 18, 25, 0.82);
          border: 1px solid rgba(251, 114, 153, 0.5);
          color: #fff;
          font-size: 15px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          backdrop-filter: blur(10px);
          pointer-events: none;
          opacity: 0;
          transition: opacity 0.16s ease, transform 0.16s ease;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
        }
        .bp-osd.show {
          opacity: 1;
          transform: translateX(-50%) scale(1);
        }

        /* 模态弹窗（防误点退出提醒） */
        .bp-modal-backdrop {
          position: fixed;
          inset: 0;
          background: rgba(0, 0, 0, 0.6);
          backdrop-filter: blur(4px);
          pointer-events: auto;
          display: none;
          align-items: center;
          justify-content: center;
          z-index: 2147483646;
        }
        .bp-modal-backdrop.open { display: flex; }
        .bp-modal {
          width: 390px;
          max-width: calc(100vw - 28px);
          background: #181b22;
          border: 1px solid rgba(251, 114, 153, 0.45);
          border-radius: 16px;
          padding: 18px;
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
        }
        .bp-modal h3 {
          margin: 0 0 8px;
          font-size: 15px;
          color: #fff;
        }
        .bp-modal p {
          margin: 0 0 14px;
          font-size: 12.5px;
          line-height: 1.6;
          color: #d1d5db;
        }

        .bp-alert {
          padding: 8px 10px;
          border-radius: 9px;
          font-size: 11.5px;
          line-height: 1.5;
          margin-bottom: 10px;
          background: rgba(245, 158, 11, 0.15);
          border: 1px solid rgba(245, 158, 11, 0.4);
          color: #fde68a;
        }
        .bp-muted { color: var(--bp-muted); font-size: 11.5px; }
        .bp-kbd {
          display: inline-block;
          padding: 1px 6px;
          border-radius: 5px;
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.18);
          font-family: ui-monospace, SFMono-Regular, monospace;
          font-size: 11px;
          color: #f9fafb;
        }
        .bp-filter-row {
          display: grid;
          grid-template-columns: 64px 1fr 42px;
          align-items: center;
          gap: 8px;
          margin-bottom: 6px;
          font-size: 12px;
        }

        /* 美化主题色卡网格 */
        .bp-preset-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px;
          margin-top: 6px;
        }
        .bp-preset-card {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 9px;
          border-radius: 11px;
          border: 1px solid var(--bp-border);
          background: rgba(255, 255, 255, 0.04);
          cursor: pointer;
          transition: all 0.16s;
          text-align: left;
          color: var(--bp-text);
        }
        .bp-preset-card:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: rgba(251, 114, 153, 0.5);
        }
        .bp-preset-card.active {
          border-color: var(--bp-pink);
          background: rgba(251, 114, 153, 0.16);
          box-shadow: 0 4px 14px rgba(251, 114, 153, 0.2);
        }
        .bp-preset-swatch {
          width: 26px;
          height: 26px;
          border-radius: 8px;
          flex-shrink: 0;
          border: 1px solid rgba(255, 255, 255, 0.35);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.5);
        }
        .bp-preset-name {
          font-size: 12px;
          font-weight: 700;
          line-height: 1.25;
        }
        .bp-preset-desc {
          font-size: 10px;
          color: var(--bp-muted);
          margin-top: 2px;
          line-height: 1.25;
        }

        /* 下载进度条 */
        .bp-progress-track {
          width: 100%;
          height: 7px;
          border-radius: 99px;
          background: rgba(255, 255, 255, 0.1);
          overflow: hidden;
          margin: 8px 0 6px;
        }
        .bp-progress-fill {
          height: 100%;
          border-radius: 99px;
          background: linear-gradient(90deg, var(--bp-blue), var(--bp-pink));
          transition: width 0.18s ease;
        }
        .bp-dl-field {
          margin-bottom: 8px;
        }
        .bp-dl-field label {
          display: block;
          font-size: 11.5px;
          color: var(--bp-muted);
          margin-bottom: 4px;
        }
        .bp-dl-field select {
          width: 100%;
        }

        /* 批量下载队列 */
        .bp-batch-groups {
          display: flex;
          gap: 6px;
          margin-bottom: 8px;
          flex-wrap: wrap;
        }
        .bp-batch-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          flex-wrap: wrap;
          margin-bottom: 7px;
        }
        .bp-batch-list {
          max-height: 215px;
          overflow-y: auto;
          border: 1px solid var(--bp-border);
          border-radius: 10px;
          padding: 4px;
          background: rgba(0, 0, 0, 0.18);
          display: flex;
          flex-direction: column;
          gap: 3px;
          margin-bottom: 8px;
          scrollbar-width: thin;
        }
        .bp-batch-item {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 5px 6px;
          border-radius: 7px;
          cursor: pointer;
          transition: background 0.14s ease;
          font-size: 11.5px;
          color: var(--bp-text);
          min-width: 0;
        }
        .bp-batch-item:hover {
          background: rgba(255, 255, 255, 0.08);
        }
        .bp-batch-item.is-current {
          background: rgba(0, 174, 236, 0.14);
          box-shadow: inset 2px 0 0 var(--bp-blue);
        }
        .bp-batch-item input[type="checkbox"] {
          margin: 0;
          accent-color: var(--bp-pink);
          flex-shrink: 0;
          cursor: pointer;
        }
        .bp-batch-badge {
          font-size: 10px;
          padding: 1px 5px;
          border-radius: 5px;
          background: rgba(255, 255, 255, 0.1);
          color: #e5e7eb;
          flex-shrink: 0;
          font-variant-numeric: tabular-nums;
        }
        .bp-batch-title {
          flex: 1;
          min-width: 0;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .bp-batch-vip {
          font-size: 9.5px;
          padding: 1px 4px;
          border-radius: 4px;
          background: rgba(251, 114, 153, 0.25);
          color: #fbcfe8;
          flex-shrink: 0;
        }
        .bp-batch-dur {
          font-size: 10.5px;
          color: var(--bp-muted);
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }
        .bp-batch-status {
          font-size: 10px;
          padding: 1px 5px;
          border-radius: 99px;
          background: rgba(255, 255, 255, 0.08);
          color: var(--bp-muted);
          flex-shrink: 0;
          white-space: nowrap;
        }
        .bp-batch-status:empty {
          display: none;
        }
        .bp-batch-status.is-run {
          background: rgba(0, 174, 236, 0.22);
          color: #bae6fd;
        }
        .bp-batch-status.is-done {
          background: rgba(34, 197, 94, 0.2);
          color: #bbf7d0;
        }
        .bp-batch-status.is-err {
          background: rgba(239, 68, 68, 0.22);
          color: #fecaca;
        }

        @keyframes bpFadeIn {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `;
