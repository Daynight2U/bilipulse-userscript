// 使用本地 Chromium 验证真实 DOM 变化。拦截所有网络请求，页面和 GM API 均为模拟环境。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../bilipulse.user.js', import.meta.url), 'utf8');
const pwPath = process.env.BP_PLAYWRIGHT || 'playwright';
describe('P · Chromium 播放器最小页面', () => {
  let browser, page;
  const errors = [];
  after(async () => { await browser?.close(); assert.deepEqual([...new Set(errors)], []); });
  before(async () => {
    const { chromium } = createRequire(import.meta.url)(pwPath);
    browser = await chromium.launch({ headless: true, executablePath: process.env.BP_CHROMIUM || undefined });
    page = await browser.newPage();
    page.on('pageerror', err => errors.push(err.message));
    const items = [2, 1.5, 1.25, 1, 0.75, 0.5].map(x =>
      '<li class="bpx-player-ctrl-playbackrate-menu-item" data-value="' + x + '">' + x + '</li>').join('');
    const html = '<!doctype html><html><body><div id="bilibili-player"><video></video>' +
      '<div style="display:flex;align-items:center"><div class="bpx-player-ctrl-playbackrate" style="height:48px;font:600 14px/34px sans-serif"><span class="bpx-player-ctrl-playbackrate-result">倍速</span></div></div>' +
      '<ul class="bpx-player-ctrl-playbackrate-menu">' + items + '</ul></div></body></html>';
    await page.route('**/*', r => r.request().isNavigationRequest()
      ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : r.abort());
    await page.goto('https://test.invalid/video/BVtest');
    await page.evaluate(() => {
      const values = new Map();
      window.readCount = 0;
      window.GM_getValue = (key, def) => { readCount++; return structuredClone(values.get(key) ?? def); };
      window.GM_setValue = (key, val) => values.set(key, structuredClone(val));
      window.fetch = async () => ({ json: async () => ({ code: -101, data: { isLogin: false } }) });
      window.labelChanges = 0;
      const label = document.querySelector('.bpx-player-ctrl-playbackrate-result');
      new MutationObserver(ms => { labelChanges += ms.length; }).observe(label, { childList: true });
    });
    await page.addScriptTag({ content: source.replace('    bootstrap();', '    window.testDownloader = MediaDownloader; window.testEnhancer = PageEnhancer; Object.assign(window, { UIManager, Store, ThemePack }); bootstrap();') });
    await page.waitForSelector('[data-bp-custom]', { state: 'attached', timeout: 5000 });
    await page.waitForTimeout(250);
  });
  async function checkListenAlignment() {
    const delta = await page.evaluate(() => {
      const center = selector => {
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(selector));
        const rect = range.getBoundingClientRect();
        return rect.top + rect.height / 2;
      };
      return Math.abs(center('.bp-listen') - center('.bpx-player-ctrl-playbackrate-result'));
    });
    assert.ok(delta <= 1, '听视频与倍速文字中心偏差 ' + delta + 'px');
  }
  test('听视频 · 原栏唯一入口、独立音轨播放、切回恢复进度', async () => {
    await page.evaluate(async () => {
      const bytes = new Uint8Array(44 + 80000);
      const header = new DataView(bytes.buffer);
      const tag = (i, text) => bytes.set(new TextEncoder().encode(text), i);
      tag(0, 'RIFF'); tag(8, 'WAVEfmt '); tag(36, 'data');
      for (const [i, n] of [[4, bytes.length - 8], [16, 16], [24, 8000], [28, 8000], [40, 80000]]) header.setUint32(i, n, true);
      bytes[20] = bytes[22] = bytes[32] = 1;
      bytes[34] = 8;
      bytes.fill(128, 44);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      const video = document.querySelector('video');
      video.src = url;
      video.muted = true;
      await video.play();
      video.currentTime = 2;
      window.savedResolve = testDownloader.resolveCurrentVideo;
      testDownloader.resolveCurrentVideo = async () => ({ audios: [{ ext: 'm4a', urls: ['https://test.invalid/broken.m4a', url] }] });
    });
    const btn = page.locator('.bp-listen');
    assert.equal(await btn.count(), 1);
    await checkListenAlignment();
    await btn.click();
    await page.waitForFunction(() => {
      const a = document.querySelector('.bp-listen-panel audio');
      return a && !a.paused && a.currentTime >= 2 && document.querySelector('video').paused;
    }, null, { timeout: 3000 });
    await checkListenAlignment();
    await page.evaluate(() => { document.querySelector('audio').currentTime = 5; });
    await btn.click();
    assert.equal(await page.locator('.bp-listen-panel').count(), 0);
    assert.ok(await page.evaluate(() => {
      const v = document.querySelector('video');
      const ok = v.currentTime >= 5 && !v.paused;
      v.pause();
      URL.revokeObjectURL(v.src);
      v.removeAttribute('src');
      v.load();
      testDownloader.resolveCurrentVideo = window.savedResolve;
      return ok;
    }));
  });

  test('DOM 变化后无未捕获的运行时异常', async () => {
    await page.evaluate(async () => {
      document.body.append(document.createElement('aside'));
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    assert.deepEqual([...new Set(errors)], []);
  });
  test('P1 · 闲置时不持续重写倍速标签', async t => {
    const stats = await page.evaluate(async () => {
      const before = labelChanges, reads = readCount;
      await new Promise(done => setTimeout(done, 1500));
      return { changes: labelChanges - before, gmReads: readCount - reads };
    });
    t.diagnostic('1500ms 内标签变化 ' + stats.changes + ' 次，GM 读取 ' + stats.gmReads + ' 次');
    assert.ok(stats.changes < 5, '静止页面的菜单发生了连续刷新');
  });
  test('P2 · 冲刺时窗口失焦应该恢复原速', async () => {
    const rates = await page.evaluate(async () => {
      const wait = ms => new Promise(done => setTimeout(done, ms));
      const media = document.querySelector('video');
      const before = media.playbackRate;
      const fire = type => document.dispatchEvent(new KeyboardEvent(type, { code: 'Backquote', bubbles: true }));
      fire('keydown');
      await wait(300);
      const sprint = media.playbackRate;
      window.dispatchEvent(new Event('blur'));
      await wait(150);
      const blur = media.playbackRate;
      fire('keyup');
      return { before, sprint, blur };
    });
    assert.ok(rates.sprint > rates.before);
    assert.equal(rates.blur, rates.before);
  });
  test('P3 · 关闭注入后恢复原有顺序，重新开启不会重复注入', async () => {
    const result = await page.evaluate(() => {
      const ui = document.getElementById('bilipulse-host').shadowRoot;
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', altKey: true, bubbles: true }));
      ui.querySelector('[data-tab="more"]').click();
      ui.querySelector('[data-sub="settings"], [data-subtab="settings"]').click();
      const toggle = ui.getElementById('bp-set-native-rate');
      const count = () => document.querySelectorAll('[data-bp-custom]').length;
      const before = count();
      toggle.click();
      const disabled = count();
      const native = [...document.querySelectorAll('li[data-value]')].map(li => Number(li.dataset.value));
      toggle.click();
      return { before, disabled, native, after: count() };
    });
    assert.equal(result.disabled, 0);
    assert.deepEqual(result.native, [2, 1.5, 1.25, 1, 0.75, 0.5]);
    assert.ok(result.before > 0);
    assert.equal(result.after, result.before);
  });

  test('登录弹窗延迟挂载时仍能按开关自动关闭', async () => {
    assert.equal(await page.evaluate(async () => {
      const toggle = document.getElementById('bilipulse-host').shadowRoot.getElementById('bp-set-close-login');
      toggle.click();
      const popup = document.createElement('div');
      popup.innerHTML = '<button class="bili-mini-close-icon"></button>';
      popup.firstChild.onclick = () => popup.remove();
      document.body.append(popup);
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      toggle.click();
      return !popup.isConnected;
    }), true);
  });
  test('独立音轨全部失败时恢复按钮且不暂停原视频', async () => {
    await page.evaluate(() => {
      window.pauseCount = 0;
      const video = document.querySelector('video');
      video.pause = () => pauseCount++;
      testDownloader.resolveCurrentVideo = async () => ({ audios: [{
        ext: 'm4a', urls: ['https://test.invalid/broken1', 'https://test.invalid/broken2']
      }] });
    });
    await page.locator('.bp-listen').click();
    await page.waitForFunction(() => document.querySelector('.bp-listen').textContent === '听视频', null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => {
      testDownloader.resolveCurrentVideo = window.savedResolve;
      delete document.querySelector('video').pause;
      return pauseCount;
    }), 0);
    assert.equal(await page.locator('.bp-listen-panel').count(), 0);
  });

  test('自定义档位、原生档位和冲刺显示均可同步', async () => {
    const result = await page.evaluate(async () => {
      const wait = ms => new Promise(done => setTimeout(done, ms));
      const label = document.querySelector('.bpx-player-ctrl-playbackrate-result');
      const snap = () => [document.querySelector('video').playbackRate, label.textContent];
      document.querySelector('li[data-value="3"]').click();
      const custom = snap();
      document.querySelector('li[data-value="1.5"]').click();
      await wait(60);
      const native = snap();
      const fire = type => document.dispatchEvent(new KeyboardEvent(type, { code: 'Backquote', bubbles: true }));
      fire('keydown');
      await wait(300);
      const sprint = snap();
      fire('keyup');
      return { custom, native, sprint, restored: snap() };
    });
    assert.deepEqual(result.custom, [3, '3.0x']);
    assert.deepEqual(result.native, [1.5, '1.5x']);
    assert.deepEqual(result.sprint, [3.5, '3.5x']);
    assert.deepEqual(result.restored, result.native);
  });

  test('长按计时完成前失焦不会延迟进入冲刺', async () => {
    assert.equal(await page.evaluate(async () => {
      const media = document.querySelector('video');
      const rate = media.playbackRate;
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backquote', bubbles: true }));
      window.dispatchEvent(new Event('blur'));
      await new Promise(done => setTimeout(done, 250));
      return media.playbackRate === rate;
    }), true);
  });

  test('延迟加载的顶部插件提示自动关闭，不触碰其他通知', async () => {
    const result = await page.evaluate(async () => {
      const clicks = [];
      for (const msg of ['其他通知', '检测到您的页面展示可能受到浏览器插件影响，建议您将当前页面加入插件白名单，以保障您的浏览体验']) {
        const bar = document.createElement('div');
        bar.style.cssText = 'position:fixed;inset:0 0 auto;height:30px';
        bar.innerHTML = '<span></span><button class="notice-close">×</button>';
        bar.querySelector('span').textContent = msg;
        bar.querySelector('button').onclick = () => { clicks.push(msg); bar.remove(); };
        document.body.append(bar);
      }
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      return clicks;
    });
    assert.equal(result.length, 1);
    assert.match(result[0], /插件白名单/);
  });

  test('播放器移除后重新挂载，控件只注入一次', async () => {
    await page.evaluate(async () => {
      const player = document.querySelector('#bilibili-player');
      player.remove();
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      player.querySelector('.bp-listen')?.remove();
      document.body.append(player);
    });
    await page.waitForSelector('.bp-listen', { timeout: 2000 });
    assert.equal(await page.locator('.bp-listen').count(), 1);
  });

  test('黑色占位层随播放器圆角裁切，网页全屏与全屏解除裁切', async () => {
    const modes = await page.evaluate(() => {
      const outer = document.createElement('div');
      outer.id = 'playerWrap';
      outer.style.cssText = 'position:fixed;top:120px;left:30px;width:400px;height:225px;background:black';
      outer.innerHTML = '<div style="background:black"><div class="bpx-player-container" style="height:225px"><div class="bpx-player-video-area"></div></div></div>';
      document.body.append(outer);
      const container = outer.querySelector('.bpx-player-container');
      const results = ['normal', 'wide', 'web', 'full'].map(mode => {
        container.dataset.screen = mode;
        const style = getComputedStyle(outer);
        return [style.borderTopLeftRadius, style.overflow, outer.contains(document.elementFromPoint(31, 121)),
          outer.contains(document.elementFromPoint(429, 121)), outer.contains(document.elementFromPoint(230, 200))];
      });
      outer.remove();
      return results;
    });
    for (const mode of modes.slice(0, 2)) assert.deepEqual(mode, ['14px', 'clip', false, false, true]);
    for (const mode of modes.slice(2)) assert.deepEqual(mode, ['0px', 'visible', true, true, true]);
  });

  test('v1.6.1 · 首页隐藏轮播下关键词过滤实时生效且动态卡片自动隐藏', async () => {
    const result = await page.evaluate(async () => {
      const settingsKey = 'bp_settings_v1';
      const cur = window.GM_getValue(settingsKey, {});
      window.GM_setValue(settingsKey, { ...cur, hideHomeCarousel: true, hideHomeAds: true, filterKeywords: ['屏蔽测试'] });
      window.testEnhancer.apply();

      const gridWrap = document.createElement('div');
      gridWrap.className = 'recommended-container_floor-aside';
      const container = document.createElement('div');
      container.className = 'container';
      gridWrap.append(container);
      document.body.append(gridWrap);

      try {
        const makeCard = (text) => {
          const card = document.createElement('div');
          card.className = 'feed-card';
          card.innerHTML = `<div class="bili-video-card"><div class="bili-video-card__info--tit">${text}</div></div>`;
          return card;
        };
        const badCard = makeCard('这是屏蔽测试视频');
        const goodCard = makeCard('这是正常视频');
        container.append(badCard, goodCard);

        // 模拟增量过滤命中新卡片（并验证内层卡片被标记时外层 feed-card 也会隐藏）
        const innerBad = makeCard('这是屏蔽测试视频2');
        const innerTarget = innerBad.querySelector('.bili-video-card');
        container.append(innerBad);
        window.testEnhancer.applyKeywordFilter(badCard, { force: true });
        window.testEnhancer.applyKeywordFilter(innerTarget, { force: true });

        const cssText = document.getElementById('bilipulse-enhance-style')?.textContent || '';
        return {
          hasExcludeRule: cssText.includes(':not([data-bp-kw-hidden="1"])'),
          badDisplay: getComputedStyle(badCard).display,
          innerBadDisplay: getComputedStyle(innerBad).display,
          goodDisplay: getComputedStyle(goodCard).display,
        };
      } finally {
        gridWrap.remove();
        window.GM_setValue(settingsKey, cur);
        window.testEnhancer.apply();
      }
    });
    assert.equal(result.hasExcludeRule, true);
    assert.equal(result.badDisplay, 'none');
    assert.equal(result.innerBadDisplay, 'none');
    assert.notEqual(result.goodDisplay, 'none');
  });

  test('v1.6.2 · 复用卡片直接修改文本节点时自动解除隐藏', async () => {
    const result = await page.evaluate(async () => {
      const settingsKey = 'bp_settings_v1';
      const cur = window.GM_getValue(settingsKey, {});
      const origFilterable = window.testEnhancer.isFilterablePage;
      window.testEnhancer.isFilterablePage = () => true;
      window.GM_setValue(settingsKey, { ...cur, hideHomeCarousel: true, filterKeywords: ['屏蔽词'] });
      window.testEnhancer.apply();

      const card = document.createElement('div');
      card.className = 'feed-card';
      const inner = document.createElement('div');
      inner.className = 'bili-video-card';
      const title = document.createElement('div');
      title.className = 'bili-video-card__info--tit';
      title.textContent = '包含屏蔽词的标题';
      inner.append(title);
      card.append(inner);
      document.body.append(card);

      try {
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const beforeHidden = card.getAttribute('data-bp-kw-hidden');
        // 原地修改 Text 节点内容（模拟虚拟列表复用卡片）
        title.firstChild.nodeValue = '正常的新标题';
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        return {
          beforeHidden,
          afterOuterHidden: card.getAttribute('data-bp-kw-hidden'),
          afterInnerHidden: inner.getAttribute('data-bp-kw-hidden'),
          afterDisplay: getComputedStyle(card).display,
        };
      } finally {
        card.remove();
        window.testEnhancer.isFilterablePage = origFilterable;
        window.GM_setValue(settingsKey, cur);
        window.testEnhancer.apply();
      }
    });
    assert.equal(result.beforeHidden, '1');
    assert.equal(result.afterOuterHidden, null);
    assert.equal(result.afterInnerHidden, null);
    assert.notEqual(result.afterDisplay, 'none');
  });

  test('v1.7.0 · 滚轮调音量默认仅全屏/网页全屏生效，普通/宽屏放行页面滚动', async () => {
    const results = await page.evaluate(() => {
      const container = document.createElement('div');
      container.className = 'bpx-player-container';
      const area = document.createElement('div');
      area.className = 'bpx-player-video-area';
      container.append(area);
      document.body.append(container);
      const video = document.querySelector('video');
      video.volume = 0.5;
      try {
        return ['normal', 'wide', 'web', 'full'].map((mode) => {
          container.setAttribute('data-screen', mode);
          const before = video.volume;
          const ev = new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true });
          area.dispatchEvent(ev);
          return { mode, prevented: ev.defaultPrevented, delta: Math.round((video.volume - before) * 100) / 100 };
        });
      } finally {
        container.remove();
      }
    });
    assert.deepEqual(results, [
      { mode: 'normal', prevented: false, delta: 0 },
      { mode: 'wide', prevented: false, delta: 0 },
      { mode: 'web', prevented: true, delta: 0.05 },
      { mode: 'full', prevented: true, delta: 0.05 },
    ]);
  });

  test('全屏胶囊 · 切换开关、替换播放器和全局隐藏', async () => {
    const states = await page.evaluate(async () => {
      const root = document.getElementById('bilibili-player');
      const pill = UIManager.shadow.getElementById('bp-pill');
      const states = [];
      const sample = async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        states.push(getComputedStyle(pill).display === 'none');
      };
      const player = document.createElement('div');
      player.className = 'bpx-player-container';
      root.append(player);
      player.dataset.screen = 'web';
      await sample();
      UIManager.moreSubTab = 'settings';
      UIManager.openDrawerTab('more');
      const toggle = UIManager.shadow.getElementById('bp-set-hide-fullscreen');
      toggle.click();
      await sample();
      toggle.click();
      await sample();
      player.dataset.screen = 'wide';
      await sample();
      player.dataset.screen = 'full';
      await sample();
      player.remove();
      await sample();
      await root.requestFullscreen();
      await sample();
      await document.exitFullscreen();
      await sample();
      Store.saveSettings({ pillHidden: true });
      UIManager.updatePill();
      root.dataset.screen = 'web';
      await sample();
      root.dataset.screen = 'normal';
      await sample();
      Store.saveSettings({ pillHidden: false });
      UIManager.updatePill();
      return states;
    });
    assert.deepEqual(states, [true, false, true, false, true, false, true, false, true, true]);
  });

  test('定时主题 · 面板修改立即生效，跨分钟自动切换且可取消', async () => {
    const result = await page.evaluate(() => {
      const RealDate = Date;
      const originalTimer = window.setTimeout;
      let trigger, delay;
      try {
        let now = new RealDate(2026, 1, 1, 19, 29, 58);
        window.Date = class extends RealDate {
          constructor(...args) { super(...(args.length ? args : [now.getTime()])); }
        };
        Store.saveSettings({ glassEnabled: true, glassPreset: 'sakura', glassAutoNight: true });
        UIManager.openDrawerTab('beauty');
        const start = UIManager.shadow.getElementById('bp-night-start');
        window.setTimeout = (fn, ms) => {
          if (ms === 2000) { trigger = fn; delay = ms; return 0; }
          return originalTimer(fn, ms);
        };
        start.value = '19:30';
        start.dispatchEvent(new Event('change'));
        const before = ThemePack.styleEl.textContent.includes('(sakura /');
        now = new RealDate(2026, 1, 1, 19, 30);
        trigger();
        const after = ThemePack.styleEl.textContent.includes('(midnight /');
        UIManager.shadow.getElementById('bp-g-autonight').click();
        return [delay, before, after, ThemePack.nightTimer === null];
      } finally {
        window.Date = RealDate;
        window.setTimeout = originalTimer;
      }
    });
    assert.deepEqual(result, [2000, true, true, true]);
  });
});
