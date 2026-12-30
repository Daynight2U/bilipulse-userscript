// 通过脚本的 Node 测试入口加载运行时。用内存存储、模拟请求和可控时钟隔离各用例。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../bilipulse.user.js', import.meta.url), 'utf8');

function account(uid) {
  return {
    uid, uname: '示例' + uid, alias: '备注' + uid, status: 'valid',
    cookies: { SESSDATA: 'mock-' + uid, bili_jct: 'mock-csrf-' + uid, DedeUserID: uid },
    refreshToken: 'mock-token-' + uid,
  };
}

const json = value => ({ json: async () => value });
const nav = uid => ({ code: 0, data: { isLogin: true, mid: Number(uid), uname: '示例' + uid } });
const loggedOut = { code: -101, data: { isLogin: false } };
const offline = async () => { throw Error('模拟断网'); };

function setup() {
  const storage = {};
  const local = new Map([['ac_time_value', account('1').refreshToken]]);
  const jar = account('1').cookies;
  const location = new URL('https://test.invalid/video/BVtest?p=1');
  const jobs = new Map();
  let seq = 0;
  const ctx = {
    URL, URLSearchParams, TextEncoder, TextDecoder, Uint8Array, Uint32Array, DataView, Blob, AbortController,
    window: { location },
    __BILIPULSE_TEST_HOOK__(api) { ctx.api = api; },
    localStorage: {
      getItem: k => local.get(k), setItem: (k, v) => local.set(k, v), removeItem: k => local.delete(k),
    },
    fetch: async () => json(nav(jar.DedeUserID)),
    GM_xmlhttpRequest: o => o.onload({ responseText: JSON.stringify(nav('2')) }),
    GM_getValue: (k, d) => structuredClone(storage[k] ?? d),
    GM_setValue: (k, v) => { storage[k] = structuredClone(v); },
    GM: { cookie: {
      list: async () => Object.entries(jar).map(([name, value]) => ({ name, value, domain: '.bilibili.com', path: '/' })),
      delete: async ({ name }) => { delete jar[name]; },
      set: async ({ name, value }) => { jar[name] = value; },
    } },
    setTimeout(fn) { jobs.set(++seq, fn); return seq; },
    clearTimeout(key) { jobs.delete(key); },
  };
  vm.runInNewContext(source, ctx, { filename: 'bilipulse.user.js' });
  ctx.document = { cookie: '', querySelector: () => null, querySelectorAll: () => [] };
  const { AccountManager: manager, Store: store, UIManager, MediaDownloader: dl, STORAGE_KEYS } = ctx.api;
  const messages = [];
  UIManager.toast = (message) => messages.push(message);
  UIManager.showPlayerOsd = () => {};
  store.saveAccounts([account('1'), account('2')]);
  store.setActiveUid('1');
  async function tick() {
    const [key, fn] = jobs.entries().next().value || [];
    assert.ok(fn, '应有一次轮询');
    jobs.delete(key);
    await fn();
  }
  function state() {
    return {
      jar, active: store.getActiveUid(), token: local.get('ac_time_value'),
      broadcast: storage[STORAGE_KEYS.SWITCH_EVENT]?.uid,
    };
  }
  return { ctx, manager, store, dl, state, tick, jobs, location, messages };
}

test('对照组 · 正常切换后身份一致', async () => {
  const { manager, state } = setup();
  assert.equal(await manager.switchTo('2', 'silent'), true);
  assert.deepEqual(state(), { jar: account('2').cookies, active: '2', token: 'mock-token-2', broadcast: '2' });
});

test('A1 · 写入第二个 Cookie 失败时恢复原会话', async () => {
  const { ctx, manager, state } = setup();
  const previous = structuredClone(state());
  const write = ctx.GM.cookie.set;
  ctx.GM.cookie.set = async d => {
    if (d.name === 'bili_jct' && d.value === 'mock-csrf-2') throw Error('模拟写入失败');
    await write(d);
  };
  assert.equal(await manager.switchTo('2', 'silent'), false);
  assert.deepEqual(state(), previous);
});

test('A2 · 校验断网时不广播切换成功，不将账号判为过期', async () => {
  const { ctx, manager, state, store } = setup();
  const previous = structuredClone(state());
  ctx.fetch = offline;
  ctx.GM_xmlhttpRequest = o => o.onerror({ error: '模拟断网' });
  const result = await manager.switchTo('2', 'silent');
  const expired = store.getAccounts()[1].status === 'expired';
  assert.deepEqual([result, state().broadcast, expired], [false, undefined, false]);
  assert.deepEqual(state(), previous);
});

test('重载切换也须通过校验，失败时不刷新、不广播', async () => {
  for (const reply of [loggedOut, nav('3'), { code: -500 }]) {
    const { ctx, manager, store, jobs, state } = setup();
    const previous = structuredClone(state());
    ctx.fetch = async () => json(reply);
    assert.equal(await manager.switchTo('2', 'reload'), false);
    assert.deepEqual(state(), previous);
    assert.equal(jobs.size, 0);
    assert.equal(store.getAccounts()[1].status === 'expired', reply === loggedOut);
  }
});

test('模拟写入被静默忽略时也能发现并恢复', async () => {
  const { ctx, manager, state } = setup();
  const previous = structuredClone(state());
  const write = ctx.GM.cookie.set;
  ctx.GM.cookie.set = async d => { if (d.value !== 'mock-csrf-2') await write(d); };
  assert.equal(await manager.switchTo('2'), false);
  assert.deepEqual(state(), previous);
});

test('无法完整回滚时清空当前身份并提示用户核对', async () => {
  const { ctx, manager, messages, state } = setup();
  ctx.GM.cookie.set = async () => { throw Error('写入不可用'); };
  assert.equal(await manager.switchTo('2'), false);
  assert.equal(state().active, '');
  assert.equal(state().broadcast, undefined);
  assert.match(messages.at(-1), /核对/);
});

test('快速重复切换时只有首次请求能更改会话', async () => {
  const { manager, state } = setup();
  const first = manager.switchTo('2');
  assert.equal(await manager.switchTo('1'), false);
  assert.equal(await first, true);
  assert.equal(state().active, '2');
  assert.equal(state().jar.DedeUserID, '2');
});

test('登录状态变化前的初始化响应不能覆盖切换结果', async () => {
  const { ctx, manager, state } = setup();
  const load = Promise.withResolvers();
  const original = ctx.fetch;
  ctx.fetch = () => load.promise;
  const pendingInit = manager.init();
  ctx.fetch = original;
  assert.equal(await manager.switchTo('2'), true);
  load.resolve(json(nav('1')));
  await pendingInit;
  assert.equal(manager.currentNav.uid, '2');
  assert.equal(state().active, '2');
});

test('广播写入失败时恢复 Cookie、UID 和刷新令牌', async () => {
  const { ctx, manager, state } = setup();
  const previous = structuredClone(state());
  const save = ctx.GM_setValue;
  ctx.GM_setValue = (key, value) => {
    if (key === ctx.api.STORAGE_KEYS.SWITCH_EVENT) throw Error('模拟存储异常');
    save(key, value);
  };
  assert.equal(await manager.switchTo('2'), false);
  assert.deepEqual(state(), previous);
});

test('子域缺少令牌或保留了其他账号的令牌时，不覆盖当前账号的正确令牌', async () => {
  const { ctx, manager, store } = setup();
  for (const stale of ['', 'mock-token-2']) {
    ctx.localStorage.setItem('ac_time_value', stale);
    assert.equal(await manager.captureCurrentAccount(), '1');
    assert.equal(store.getAccounts()[0].refreshToken, 'mock-token-1');
  }
  assert.equal(await manager.switchTo('2'), true);
  assert.equal(store.getAccounts()[0].refreshToken, 'mock-token-1');
});

test('重载模式仅在校验通过后安排一次刷新', async () => {
  const { manager, jobs, state } = setup();
  assert.equal(await manager.switchTo('2', 'reload'), true);
  assert.equal(jobs.size, 1);
  assert.equal(state().broadcast, '2');
});

test('仅清本地凭证时保留账号库，并同步清空当前账号', async () => {
  const { manager, store, state } = setup();
  assert.equal(await manager.clearLocalSessionOnly(), true);
  assert.deepEqual(state(), { jar: {}, active: '', token: undefined, broadcast: '' });
  assert.equal(store.getAccounts()[0].cookies.SESSDATA, 'mock-1');
});

test('A3 · 旧的用户信息与当前 Cookie 身份不符时不覆盖其他账号', async () => {
  const { manager, store } = setup();
  await manager.captureCurrentAccount({ silent: true, navData: { isLogin: true, uid: '2', uname: '示例2' } });
  assert.deepEqual(store.getAccounts()[1].cookies, account('2').cookies);
});

test('A4 · 全库检测期间新建、删除和修改备注均保留', async () => {
  const { ctx, manager, store } = setup();
  ctx.GM_xmlhttpRequest = o => {
    const uid = (o.cookie || o.headers.Cookie).includes('mock-1') ? '1' : '2';
    o.onload({ responseText: JSON.stringify(nav(uid)) });
  };
  const checking = manager.verifyAllAccounts();
  manager.deleteAccount('1');
  manager.updateAlias('2', '已修改');
  manager.upsertAccount(account('3'));
  await checking;
  assert.deepEqual(store.getAccounts().map(a => [a.uid, a.alias]), [['2', '已修改'], ['3', '备注3']]);
});

test('A5 · 手动导入确认未登录的凭证时不覆盖原记录', async () => {
  const { ctx, manager, store } = setup();
  ctx.GM_xmlhttpRequest = o => o.onload({ responseText: JSON.stringify(loggedOut) });
  const ok = await manager.importManualCookie('DedeUserID=2; SESSDATA=mock-invalid');
  const saved = store.getAccounts()[1];
  assert.deepEqual([ok, saved.cookies.SESSDATA], [false, 'mock-2']);
});

test('导入新会话保留备注，不混用旧令牌和旧 Cookie', async () => {
  const { manager, store } = setup();
  assert.equal(await manager.importManualCookie('SESSDATA=renewed'), true);
  const saved = store.getAccounts()[1];
  assert.deepEqual(saved.cookies, { SESSDATA: 'renewed', DedeUserID: '2' });
  assert.equal(saved.refreshToken, '');
  assert.equal(saved.alias, '备注2');
});

test('全库检测完成时不把旧会话的过期状态套用到新会话', async () => {
  const { ctx, manager, store } = setup();
  ctx.GM_xmlhttpRequest = o => o.onload({ responseText: JSON.stringify(loggedOut) });
  const checking = manager.verifyAllAccounts();
  await Promise.resolve();
  manager.upsertAccount({ uid: '2', cookies: { SESSDATA: 'renewed', DedeUserID: '2' } });
  await checking;
  const [first, second] = store.getAccounts();
  assert.equal(first.status, 'expired');
  assert.equal(second.cookies.SESSDATA, 'renewed');
  assert.equal(second.status, 'valid');
});

test('刷新二维码后忽略上一次生成请求的迟到响应', async () => {
  const { ctx, manager, jobs } = setup();
  const requests = [], drawn = [];
  ctx.GM_xmlhttpRequest = o => requests.push(o);
  const callbacks = {
    onQrReady: url => drawn.push(url), onStatus() {}, onSuccess: assert.fail, onError: assert.fail,
  };
  const first = manager.startQrLogin(callbacks);
  const second = manager.startQrLogin(callbacks);
  const reply = url => ({ responseText: JSON.stringify({ code: 0, data: { url, qrcode_key: url } }) });
  requests[1].onload(reply('new'));
  await second;
  requests[0].onload(reply('old'));
  await first;
  assert.deepEqual(drawn, ['new']);
  assert.equal(jobs.size, 1);
  manager.stopQrLogin();
  assert.equal(jobs.size, 0);
});

for (const scenario of ['正常', '缺少凭证', '获取用户信息断网']) {
  test('A6 · 扫码确认后应有明确结果 / ' + scenario, async () => {
    const { ctx, manager, tick, jobs } = setup();
    const outcomes = [];
    ctx.GM_xmlhttpRequest = o => {
      const reply = data => o.onload({ responseHeaders: '', responseText: JSON.stringify({ code: 0, data }) });
      if (o.url.includes('/generate')) reply({ url: 'https://test.invalid', qrcode_key: 'mock' });
      else if (o.url.includes('/poll')) reply({
        code: 0, url: 'https://test.invalid/?DedeUserID=3' + (scenario === '缺少凭证' ? '' : '&SESSDATA=mock-3'),
      });
      else if (scenario === '获取用户信息断网') o.onerror({ error: '模拟断网' });
      else reply(nav('3').data);
    };
    await manager.startQrLogin({
      onQrReady() {}, onStatus() {}, onSuccess: () => outcomes.push('成功'), onError: () => outcomes.push('失败'),
    });
    await tick();
    assert.deepEqual(outcomes, [scenario === '正常' ? '成功' : '失败']);
    assert.equal(jobs.size, 0);
  });
}

test('D1 · 切到第二分 P 后不复用第一分 P 的播放地址', async () => {
  const { ctx, dl, location } = setup();
  location.search = '?p=2';
  ctx.window.__INITIAL_STATE__ = {
    videoData: { bvid: 'BVtest', title: '示例', cid: 111, pages: [{ cid: 111 }, { cid: 222 }] },
  };
  ctx.window.__playinfo__ = {
    data: { cid: 111, dash: { video: [{ id: 80, codecid: 7, baseUrl: 'https://test.invalid/111.m4s' }] } },
  };
  dl.getWbiKeys = offline;
  ctx.fetch = offline;
  const result = await dl.resolveCurrentVideo();
  assert.equal(result?.videos.some(v => v.urls.includes('https://test.invalid/111.m4s')) ?? false, false);
});

test('D2 · 找不到指定番剧分集时不退回第一集', async () => {
  const { ctx, location, dl } = setup();
  location.pathname = '/bangumi/play/ep123';
  ctx.fetch = async () => json({ code: 0, result: { episodes: [{ id: 111, cid: 1234, title: '第一集' }] } });
  await assert.rejects(dl.extractVideoMeta(), /分集/);
});

test('内嵌数据与查询接口均缺少目标分 P 时停止解析', async () => {
  const { ctx, dl, location } = setup();
  location.search = '?p=2';
  const videoData = { bvid: 'BVtest', cid: 111, pages: [{ cid: 111 }] };
  ctx.window.__INITIAL_STATE__ = { videoData };
  ctx.fetch = async () => json({ code: 0, data: videoData });
  await assert.rejects(dl.extractVideoMeta(), /P2/);
});

test('D3 · 番剧无可用流时给出明确错误', async () => {
  const { ctx, location, dl } = setup();
  location.pathname = '/bangumi/play/ep123';
  ctx.fetch = async url => url.includes('/season?')
    ? json({ code: 0, result: { episodes: [{ id: 123, cid: 222, title: '示例' }] } })
    : json({ code: -1, message: '模拟取流失败' });
  await dl.resolveCurrentVideo();
  assert.ok(dl.resolveError, '无音轨、视频轨及直连文件时不应显示解析成功');
});

test('D4 · 多段直连响应不能只下载第一段并当作完整文件', async () => {
  const { ctx, dl } = setup();
  ctx.window.__INITIAL_STATE__ = { videoData: { bvid: 'BVtest', cid: 111, title: '示例' } };
  dl.getWbiKeys = async () => ({ imgKey: 'ab'.repeat(16), subKey: 'cd'.repeat(16) });
  ctx.fetch = async () => json({ code: 0, data: { durl: [
    { url: 'https://test.invalid/part1.mp4', size: 99 }, { url: 'https://test.invalid/part2.mp4', size: 87 },
  ] } });
  assert.equal(await dl.resolveCurrentVideo(), null);
  assert.ok(dl.resolveError);
});

test('多段直连不可用时仍允许选择同一分 P 的 DASH 轨道', async () => {
  const { ctx, dl, location } = setup();
  location.search = '?p=2';
  ctx.window.__INITIAL_STATE__ = {
    videoData: { bvid: 'BVtest', title: '示例', pages: [{ cid: 111 }, { cid: 222, part: '第二集' }] },
  };
  ctx.window.__playinfo__ = { data: { cid: '222', dash: {
    video: [{ id: 80, codecid: 7, baseUrl: 'https://test.invalid/222.m4s' }],
  } } };
  dl.getWbiKeys = async () => ({ imgKey: 'ab'.repeat(16), subKey: 'cd'.repeat(16) });
  ctx.fetch = async () => json({ code: 0, data: { durl: [{ url: 'a' }, { url: 'b' }] } });
  const data = await dl.resolveCurrentVideo();
  assert.equal(data.meta.partTitle, '第二集');
  assert.equal(data.videos[0].urls[0], 'https://test.invalid/222.m4s');
  assert.equal(data.directMp4, null);
  location.search = '?p=3';
  assert.equal(dl.currentData, null);
});

test('较早发出的解析请求不覆盖新页面的成功结果', async () => {
  const { dl, location } = setup();
  const delayed = Promise.withResolvers();
  dl.extractVideoMeta = async () => ({ title: location.search });
  dl.fetchPlayStreams = meta => meta.title === '?p=1' ? delayed.promise :
    { directMp4: dl.singleMp4({ durl: [{ url: 'https://test.invalid/2.mp4' }] }) };
  const first = dl.resolveCurrentVideo();
  await Promise.resolve();
  location.search = '?p=2';
  const latest = await dl.resolveCurrentVideo();
  delayed.resolve({ directMp4: { urls: ['https://test.invalid/1.mp4'] } });
  assert.equal(await first, null);
  assert.equal(latest.directMp4.urls[0], 'https://test.invalid/2.mp4');
  assert.equal(dl.currentData, latest);
  assert.equal(dl.resolveError, '');
});

test('U1 · 自定义壁纸遮罩调到 0% 时没有 22% 的默认遮罩', () => {
  const { ctx } = setup();
  const css = ctx.api.ThemePack.buildCss({
    ...ctx.api.DEFAULT_SETTINGS, glassPreset: 'custom', glassWallpaperUrl: 'https://test.invalid/bg.jpg',
    glassWallpaperDim: 0,
  });
  assert.ok(css.includes('https://test.invalid/bg.jpg'));
  assert.equal(/linear-gradient\(rgba\(0, 0, 0, 0\.22\)/.test(css), false, '遮罩设为 0% 但输出仍为 22%');
});

test('破茧 · 每批四个领域，相邻两批话题不重复', () => {
  const { Discovery } = setup().ctx.api;
  for (let i = 0; i < 50; i++) {
    const prev = Discovery.batch.map(item => item.topic);
    Discovery.refresh();
    assert.equal(new Set(Discovery.batch.map(item => item.category)).size, 4);
    assert.ok(Discovery.batch.every(item => !prev.includes(item.topic)));
  }
});

test('Star · 同日去重，第三天全屏延后，退出全屏仅提示一次', () => {
  const { ctx } = setup();
  const ui = ctx.api.UIManager;
  let shown = 0;
  ctx.document.visibilityState = 'visible';
  ctx.document.createElement = () => ({
    style: {}, setAttribute() {}, querySelectorAll: () => [], addEventListener() {},
    showModal() { shown++; },
  });
  ui.shadow = { getElementById: () => ({ classList: { add() {} } }), appendChild() {} };
  ui.renderActiveTab = () => {};
  const open = () => { ui.drawerOpen = false; ui.openDrawerTab(); };
  open();
  open();
  assert.equal(ctx.api.Discovery.usage().days, 1);
  ctx.GM_setValue('bp_local_usage', { days: 2, opens: 3, searches: 0, last: 'yesterday' });
  ctx.document.fullscreenElement = {};
  open();
  assert.equal(shown, 0);
  ctx.document.fullscreenElement = null;
  open();
  open();
  assert.equal(shown, 1);
});

test('主题 · 新安装默认极夜，浅色卡片各自着色并保留已选预设', () => {
  const { ctx, store } = setup();
  assert.equal(store.getSettings().glassEnabled, true);
  assert.equal(store.getSettings().glassPreset, 'midnight');
  const cards = new Set();
  for (const glassPreset of ['sakura', 'glacier', 'sunset']) {
    store.saveSettings({ glassPreset });
    const settings = store.getSettings();
    assert.equal(settings.glassPreset, glassPreset);
    const css = ctx.api.ThemePack.buildCss(settings);
    cards.add(css.match(/--bp-glass-bg: ([^;]+)/)[1]);
  }
  assert.equal(cards.size, 3);
});

test('配置导出不含账号 Cookie，导入不覆盖现有账号库', () => {
  const { ctx, store } = setup();
  store.saveAccounts([{ uid: '123', uname: '测试号', cookies: { SESSDATA: 'secret_sess' } }]);
  store.saveSettings({ glassPreset: 'glacier', autoBestQuality: true, wheelVolume: false });
  store.setUploaderSpeed('999', 2.25);
  store.saveBookmarks('BV123', [{ id: 'b1', time: 42, note: '重点' }]);
  const exported = store.exportAllConfig();
  const json = JSON.stringify(exported);
  assert.ok(!json.includes('secret_sess'), '导出配置绝不能包含 SESSDATA');
  assert.equal('accounts' in exported, false);

  store.saveSettings({ glassPreset: 'midnight', autoBestQuality: false });
  store.setUploaderSpeed('999', 1.0);
  const res = store.importAllConfig(json);
  assert.equal(res.ok, true);
  assert.equal(store.getSettings().glassPreset, 'glacier');
  assert.equal(store.getSettings().autoBestQuality, true);
  assert.equal(store.getUploaderSpeed('999'), 2.25);
  assert.equal(store.getAccounts()[0].cookies.SESSDATA, 'secret_sess');
});

test('破茧探索 · 自定义主题、不感兴趣过滤与近期去重', () => {
  const { Discovery } = setup().ctx.api;
  assert.equal(Discovery.addCustomTopic('摄影', '胶片冲洗'), true);
  assert.equal(Discovery.addCustomTopic('摄影', '胶片冲洗'), false);
  Discovery.setFeedback('自然', 'dislike');
  for (let i = 0; i < 20; i++) {
    const prev = Discovery.batch.map((item) => item.topic);
    Discovery.refresh();
    assert.equal(new Set(Discovery.batch.map((item) => item.category)).size, 4);
    assert.ok(Discovery.batch.every((item) => !prev.includes(item.topic)));
    assert.ok(Discovery.batch.every((item) => item.category !== '自然'), '不感兴趣的分类应被过滤');
  }
  Discovery.removeCustomTopic('胶片冲洗');
  assert.equal(Discovery.getPrefs().customTopics.length, 0);
});

test('下载 · 预估合并体积及合并阶段取消不会调用保存', async () => {
  const { ctx, dl } = setup();
  let saved = 0;
  dl.saveBlob = () => { saved++; };
  dl.resolvedKey = ctx.api.UrlCleaner.getVideoKey();
  dl.resolvedData = {
    meta: { title: 'Test' },
    videos: [{ qnName: '1080P', estimatedBytes: 400 * 1024 * 1024, urls: ['https://test.invalid/v.m4s'] }],
    audios: [{ label: '192K', ext: 'm4a', estimatedBytes: 10 * 1024 * 1024, urls: ['https://test.invalid/a.m4s'] }],
  };
  assert.equal(dl.getEstimatedMergedBytes(), 410 * 1024 * 1024);
  assert.ok(dl.getEstimatedMergedBytes() >= dl.LARGE_FILE_WARN_BYTES);

  // 模拟进入 muxAsync 后用户取消下载
  dl.downloadBinaryWithFallback = async (_urls, _p, signal) => {
    dl.abortCurrent();
    if (signal?.aborted) throw new Error('__ABORTED__');
    return new ArrayBuffer(16);
  };
  await dl.downloadMergedMp4();
  assert.equal(saved, 0);
  assert.equal(dl.task.active, false);
});

test('UP 主独立倍速记忆按 mid 保存与读取', () => {
  const { ctx, store } = setup();
  const pe = ctx.api.PlayerEngine;
  ctx.window.__INITIAL_STATE__ = { videoData: { owner: { mid: 4242, name: '测试UP' } } };
  store.saveSettings({ speedRememberMode: 'per_uploader', currentSpeed: 1.0 });
  pe.persistSpeed(2.5);
  assert.equal(store.getUploaderSpeed('4242'), 2.5);
  assert.equal(pe.getTargetInitialSpeed(), 2.5);
});

test('下载 · 分块 Range 续传在单块失败后仅重试失败块', async () => {
  const { ctx, dl } = setup();
  const payload = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
  const ranges = [];
  let failedOnce = false;
  ctx.GM_xmlhttpRequest = (opts) => {
    const r = opts.headers.Range;
    ranges.push(r);
    const [, startStr, endStr] = r.match(/bytes=(\d+)-(\d+)/);
    const start = Number(startStr);
    const end = Number(endStr);
    if (start === 9 && !failedOnce) {
      failedOnce = true;
      opts.onerror();
      return { abort() {} };
    }
    const slice = payload.slice(start, end + 1).buffer;
    opts.onload({
      status: 206,
      response: slice,
      responseHeaders: `Content-Range: bytes ${start}-${end}/${payload.length}\r\n`,
    });
    return { abort() {} };
  };
  // 跳过退避等待
  ctx.setTimeout = (fn) => { fn(); return 1; };
  const buf = await dl.downloadChunkedSingle('https://cdn.test/v.m4s', null, null, { chunkSize: 8, maxRetries: 3 });
  assert.deepEqual([...new Uint8Array(buf)], [...payload]);
  // 预期: 0-0 probe, 1-8 chunk0, 9-16 fail, 9-16 retry, 17-19 chunk2 -> chunk0 不应被重复拉取
  assert.deepEqual(ranges, ['bytes=0-0', 'bytes=1-8', 'bytes=9-16', 'bytes=9-16', 'bytes=17-19']);
});

test('下载 · 不支持 Range 的 200 响应无缝回退到整文件下载', async () => {
  const { ctx, dl } = setup();
  const payload = Uint8Array.from([10, 20, 30, 40]);
  ctx.GM_xmlhttpRequest = (opts) => {
    opts.onload({ status: 200, response: payload.buffer, responseHeaders: '' });
    return { abort() {} };
  };
  const buf = await dl.downloadChunkedSingle('https://cdn.test/full.m4s', null, null, { chunkSize: 2, maxRetries: 2 });
  assert.deepEqual([...new Uint8Array(buf)], [10, 20, 30, 40]);
});

test('下载 · File System Access 流式直写按顺序写入分片并关闭', async () => {
  const { dl } = setup();
  const written = [];
  let closed = false;
  let blobSaved = false;
  dl.saveBlob = () => { blobSaved = true; };
  const handle = {
    async createWritable() {
      return {
        async write(chunk) { written.push(Array.from(chunk)); },
        async close() { closed = true; },
        async abort() {},
      };
    },
  };
  const mode = await dl.saveChunksToDisk([new Uint8Array([1, 2]), new Uint8Array([3, 4, 5])], 'a.mp4', 'video/mp4', handle);
  assert.equal(mode, 'stream');
  assert.equal(closed, true);
  assert.equal(blobSaved, false);
  assert.deepEqual(written, [[1, 2], [3, 4, 5]]);
});

test('画中画 · togglePictureInPicture 支持进入/退出并同步倍速', async () => {
  const { ctx } = setup();
  const pe = ctx.api.PlayerEngine;
  let pipRequested = false;
  let pipExited = false;
  const video = {
    playbackRate: 1.0,
    disablePictureInPicture: true,
    async requestPictureInPicture() {
      pipRequested = true;
      ctx.document.pictureInPictureElement = video;
    },
  };
  ctx.document.pictureInPictureEnabled = true;
  ctx.document.pictureInPictureElement = null;
  ctx.document.exitPictureInPicture = async () => {
    pipExited = true;
    ctx.document.pictureInPictureElement = null;
  };
  pe.getMediaElement = () => video;
  pe.activeSpeed = 2.0;

  const enterRes = await pe.togglePictureInPicture();
  assert.equal(enterRes.active, true);
  assert.equal(pipRequested, true);
  assert.equal(video.playbackRate, 2.0);

  const exitRes = await pe.togglePictureInPicture();
  assert.equal(exitRes.active, false);
  assert.equal(pipExited, true);
});

test('配置导入导出 · 新字段完整往返', () => {
  const { store } = setup();
  store.saveSettings({
    chunkedDownload: false,
    useWorkerMux: false,
    preferStreamSave: true,
    wheelVolumeFullOnly: false,
    glassNightStart: '19:45', glassNightEnd: '05:15', hidePillFullscreen: false,
    hotkeys: { ...store.getSettings().hotkeys, togglePip: 'Alt+KeyO' },
    filterKeywords: ['剧透', 'up:营销号'],
  });
  const exported = store.exportAllConfig();
  assert.equal(exported.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  assert.equal(exported.settings.wheelVolumeFullOnly, false);
  assert.equal(exported.settings.hotkeys.togglePip, 'Alt+KeyO');
  assert.deepEqual(exported.settings.filterKeywords, ['剧透', 'up:营销号']);
  assert.equal(exported.settings.chunkedDownload, false);
  assert.equal(exported.settings.useWorkerMux, false);
  assert.equal(exported.settings.preferStreamSave, true);

  store.saveSettings({ filterKeywords: [], chunkedDownload: true, preferStreamSave: false,
    glassNightStart: '22:00', glassNightEnd: '07:00', hidePillFullscreen: true });
  const res = store.importAllConfig(JSON.stringify(exported));
  assert.equal(res.ok, true);
  const restored = store.getSettings();
  assert.equal(restored.hotkeys.togglePip, 'Alt+KeyO');
  assert.deepEqual(restored.filterKeywords, ['剧透', 'up:营销号']);
  assert.equal(restored.chunkedDownload, false);
  assert.equal(restored.useWorkerMux, false);
  assert.equal(restored.preferStreamSave, true);
  assert.equal(restored.glassNightStart, '19:45');
  assert.equal(restored.glassNightEnd, '05:15');
  assert.equal(restored.hidePillFullscreen, false);
});

test('v1.6.1 · 首页隐藏轮播样式不覆盖关键词过滤隐藏且支持增量过滤', () => {
  const { ctx, store } = setup();
  const pe = ctx.api.PageEnhancer;
  const styleEl = { id: '', textContent: '' };
  ctx.document.head = { appendChild() {} };
  ctx.document.documentElement = { appendChild() {} };
  ctx.document.createElement = () => styleEl;
  store.saveSettings({ hideHomeCarousel: true, hideHomeAds: true, filterKeywords: ['屏蔽词'] });
  pe.apply();
  assert.equal(pe.hasActiveKeywords, true);
  assert.match(styleEl.textContent, /:not\(\[data-bp-kw-hidden="1"\]\):not\(:has\(\[data-bp-kw-hidden="1"\]\)\)/);
  assert.match(styleEl.textContent, /\.feed-card\[data-bp-kw-hidden="1"\]/);

  // 模拟动态新增卡片增量过滤（自身匹配 CARD_SELECTOR）
  const attrs = new Map();
  const card = {
    textContent: '包含屏蔽词的新视频',
    matches: (sel) => sel.includes('.feed-card'),
    querySelectorAll: () => [],
    querySelector: () => null,
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
  };
  const res = pe.applyKeywordFilter(card, { force: true });
  assert.equal(res.hidden, 1);
  assert.equal(attrs.get('data-bp-kw-hidden'), '1');

  store.saveSettings({ filterKeywords: [] });
  pe.applyKeywordFilter(card, { force: true });
  assert.equal(pe.hasActiveKeywords, false);
  assert.equal(attrs.get('data-bp-kw-hidden'), undefined);
});

test('v1.6.1 · 磁盘流式写入在取消后立即中止且不关闭提交', async () => {
  const { dl } = setup();
  const controller = new AbortController();
  const written = [];
  let aborted = false;
  let closed = false;
  const handle = {
    async createWritable() {
      return {
        async write(chunk) {
          written.push(Array.from(chunk));
          if (written.length === 1) controller.abort();
        },
        async close() { closed = true; },
        async abort() { aborted = true; },
      };
    },
  };
  await assert.rejects(
    () => dl.saveChunksToDisk(
      [new Uint8Array([1]), new Uint8Array([2]), new Uint8Array([3])],
      'cancel.mp4',
      'video/mp4',
      handle,
      controller.signal
    ),
    /__ABORTED__/
  );
  assert.equal(written.length, 1);
  assert.equal(aborted, true);
  assert.equal(closed, false);
});

test('v1.6.1 · 分块下载拒绝 Content-Range 起止位置不匹配的错误片段', async () => {
  const { ctx, dl } = setup();
  const payload = Uint8Array.from({ length: 20 }, (_, i) => i + 1);
  let attemptsForChunk1 = 0;
  ctx.GM_xmlhttpRequest = (opts) => {
    const [, startStr, endStr] = opts.headers.Range.match(/bytes=(\d+)-(\d+)/);
    const start = Number(startStr);
    const end = Number(endStr);
    if (start === 9) {
      attemptsForChunk1++;
      // 返回长度相同(8)但 Content-Range 错位为 0-7 的污染片段
      opts.onload({
        status: 206,
        response: payload.slice(0, 8).buffer,
        responseHeaders: `Content-Range: bytes 0-7/${payload.length}\r\n`,
      });
      return { abort() {} };
    }
    opts.onload({
      status: 206,
      response: payload.slice(start, end + 1).buffer,
      responseHeaders: `Content-Range: bytes ${start}-${end}/${payload.length}\r\n`,
    });
    return { abort() {} };
  };
  ctx.setTimeout = (fn) => { fn(); return 1; };
  await assert.rejects(
    () => dl.downloadChunkedSingle('https://cdn.test/corrupt.m4s', null, null, { chunkSize: 8, maxRetries: 2 }),
    /分块范围校验失败/
  );
  assert.equal(attemptsForChunk1, 2);

  // 第一次错位，第二次返回正确 Content-Range 时应成功恢复
  let badOnce = true;
  ctx.GM_xmlhttpRequest = (opts) => {
    const [, startStr, endStr] = opts.headers.Range.match(/bytes=(\d+)-(\d+)/);
    const start = Number(startStr);
    const end = Number(endStr);
    if (start === 9 && badOnce) {
      badOnce = false;
      opts.onload({
        status: 206,
        response: payload.slice(0, 8).buffer,
        responseHeaders: `Content-Range: bytes 0-7/${payload.length}\r\n`,
      });
      return { abort() {} };
    }
    opts.onload({
      status: 206,
      response: payload.slice(start, end + 1).buffer,
      responseHeaders: `Content-Range: bytes ${start}-${end}/${payload.length}\r\n`,
    });
    return { abort() {} };
  };
  const recovered = await dl.downloadChunkedSingle('https://cdn.test/corrupt.m4s', null, null, { chunkSize: 8, maxRetries: 2 });
  assert.deepEqual([...new Uint8Array(recovered)], [...payload]);
});

test('v1.6.1 · 听视频自动续播失败后不再无限重试，且切分 P 可保留睡眠定时', async () => {
  const { ctx, dl } = setup();
  const pe = ctx.api.PlayerEngine;
  let resolveCalls = 0;
  dl.resolveCurrentVideo = async () => {
    resolveCalls++;
    throw new Error('模拟无音轨');
  };
  const panel = { remove() {}, querySelector: () => null, querySelectorAll: () => [] };
  const btn = { isConnected: true, textContent: '听视频', setAttribute() {} };
  const audio = {
    controls: false, readyState: 0, paused: true, error: null,
    pause() {}, removeAttribute() {}, load() {}, addEventListener() {},
  };
  const media = {
    isConnected: true, paused: true, currentTime: 0, playbackRate: 1, volume: 1, muted: false,
    addEventListener() {},
  };
  const player = { contains: (m) => m === media, querySelector: () => null };

  ctx.document.createElement = (tag) => (tag === 'audio' ? audio : panel);
  pe.getMediaElement = () => media;
  pe.getPlayerContainer = () => player;
  pe.listenLayout = { button: btn };
  pe.listenAutoContinue = true;
  pe.listenFailedKey = '';
  pe.listenAttemptedKey = '';
  pe.injectNativeRateMenu = () => {};
  pe.attachListenButton = () => {};
  pe.applyAutoScreenMode = () => {};
  pe.applyAutoBestQuality = () => {};

  // 连续触发 3 次 tickAttach：只应解析一次并关闭 listenAutoContinue
  pe.tickAttach();
  await new Promise((resolve) => setImmediate(resolve));
  pe.tickAttach();
  pe.tickAttach();
  assert.equal(resolveCalls, 1);
  assert.equal(pe.listenAutoContinue, false);

  // 验证切分 P 时 preserveSleep 保留剩余睡眠定时时间戳
  const endAt = Date.now() + 600000;
  pe.listenSleepEndAt = endAt;
  pe.listenSession = {
    media, button: btn, audio, panel, events: new AbortController(), key: 'BVold', active: false, position: 0,
  };
  pe.stopListening(false, { preserveSleep: true });
  assert.equal(pe.listenSleepEndAt, endAt);
});

test('v1.6.2 · 整文件下载与分块回退均拒绝残缺响应或部分 206', async () => {
  const { ctx, dl } = setup();
  // 1) 200 但 Content-Length: 10 实际只返回 2 字节
  ctx.GM_xmlhttpRequest = (opts) => {
    opts.onload({ status: 200, response: new Uint8Array([1, 2]).buffer, responseHeaders: 'Content-Length: 10\r\n' });
    return { abort() {} };
  };
  await assert.rejects(() => dl.downloadBinarySingle('https://cdn.test/trunc.m4s'), /下载不完整/);

  // 2) 部分 206（非 0..total-1）
  ctx.GM_xmlhttpRequest = (opts) => {
    opts.onload({ status: 206, response: new Uint8Array([1, 2]).buffer, responseHeaders: 'Content-Range: bytes 0-1/10\r\n' });
    return { abort() {} };
  };
  await assert.rejects(() => dl.downloadBinarySingle('https://cdn.test/part.m4s'), /仅返回部分内容/);

  // 3) 分块探测得知 total=10 (<= chunkSize)，回退整文件无 Content-Length 但只返回 2 字节
  ctx.GM_xmlhttpRequest = (opts) => {
    if (opts.headers?.Range === 'bytes=0-0') {
      opts.onload({ status: 206, response: new Uint8Array([1]).buffer, responseHeaders: 'Content-Range: bytes 0-0/10\r\n' });
    } else {
      opts.onload({ status: 200, response: new Uint8Array([1, 2]).buffer, responseHeaders: '' });
    }
    return { abort() {} };
  };
  await assert.rejects(() => dl.downloadChunkedSingle('https://cdn.test/fb.m4s', null, null, { chunkSize: 1024 }), /下载体积不匹配/);

  // 4) 正常完整 200 匹配 Content-Length 应成功
  ctx.GM_xmlhttpRequest = (opts) => {
    opts.onload({ status: 200, response: new Uint8Array(10).fill(7).buffer, responseHeaders: 'Content-Length: 10\r\n' });
    return { abort() {} };
  };
  const ok = await dl.downloadBinarySingle('https://cdn.test/ok.m4s');
  assert.equal(ok.byteLength, 10);
});

test('v1.6.2 · 嵌套复用卡片文本变更后同时清除外层与内层隐藏标记', () => {
  const { ctx, store } = setup();
  const pe = ctx.api.PageEnhancer;
  store.saveSettings({ filterKeywords: ['屏蔽词'] });

  const makeEl = (selMatch, parent = null) => {
    const attrs = new Map();
    const el = {
      textContent: '包含屏蔽词的视频',
      parentElement: parent,
      matches: (sel) => sel.includes(selMatch),
      closest(sel) {
        if (this.matches(sel)) return this;
        return this.parentElement ? this.parentElement.closest(sel) : null;
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      getAttribute: (k) => attrs.get(k) ?? null,
      setAttribute: (k, v) => attrs.set(k, v),
      removeAttribute: (k) => attrs.delete(k),
    };
    return el;
  };
  const outer = makeEl('.feed-card', null);
  const inner = makeEl('.bili-video-card', outer);
  outer.querySelectorAll = () => [inner];

  // 先标记为隐藏
  assert.equal(pe.applyKeywordFilter(inner, { force: true }).hidden, 2);
  assert.equal(outer.getAttribute('data-bp-kw-hidden'), '1');
  assert.equal(inner.getAttribute('data-bp-kw-hidden'), '1');

  // 复用卡片改为正常标题，仅从内层节点触发重新过滤也必须连同外层一起解除隐藏
  outer.textContent = '正常的教程视频';
  inner.textContent = '正常的教程视频';
  assert.equal(pe.applyKeywordFilter(inner, { force: true }).hidden, 0);
  assert.equal(outer.getAttribute('data-bp-kw-hidden'), null);
  assert.equal(inner.getAttribute('data-bp-kw-hidden'), null);
});

test('v1.7.0 · isFullscreenMode 仅在网页全屏或全屏模式返回 true', () => {
  const { ctx } = setup();
  const pe = ctx.api.PlayerEngine;
  let screen = 'normal';
  const container = { getAttribute: (k) => (k === 'data-screen' ? screen : null) };
  pe.getPlayerContainer = () => container;
  ctx.document.fullscreenElement = null;
  ctx.document.webkitFullscreenElement = null;

  assert.equal(pe.isFullscreenMode(), false);
  screen = 'wide';
  assert.equal(pe.isFullscreenMode(), false);
  screen = 'web';
  assert.equal(pe.isFullscreenMode(), true);
  screen = 'full';
  assert.equal(pe.isFullscreenMode(), true);
  screen = 'normal';
  ctx.document.fullscreenElement = {};
  assert.equal(pe.isFullscreenMode(), true);
});

test('v1.7.0 · resolveBatchCatalog 提取分 P、UGC 合集与番剧选集目录', async () => {
  const { ctx, dl, location } = setup();
  location.pathname = '/video/BVbatch1';
  location.search = '?p=2';
  ctx.window.__INITIAL_STATE__ = {
    videoData: {
      bvid: 'BVbatch1',
      aid: 1001,
      cid: 222,
      title: '多P课程',
      pages: [
        { page: 1, cid: 111, part: '导学', duration: 60 },
        { page: 2, cid: 222, part: '实战', duration: 120 },
      ],
      ugc_season: {
        title: '完整合集',
        sections: [
          {
            title: '正片',
            episodes: [
              { bvid: 'BVbatch1', cid: 111, title: '第一讲', arc: { duration: 60 } },
              { bvid: 'BVbatch2', cid: 333, title: '第二讲', arc: { duration: 90 } },
            ],
          },
        ],
      },
    },
  };
  const groups = await dl.resolveBatchCatalog({ force: true });
  assert.deepEqual([...groups.map((g) => g.key)], ['pages', 'season']);
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[0].items[1].isCurrent, true);
  assert.equal(groups[1].items.length, 2);
  assert.equal(dl.batch.activeGroupKey, 'pages');

  // 番剧选集提取
  dl.resetBatchCatalog();
  location.pathname = '/bangumi/play/ep5002';
  location.search = '';
  ctx.fetch = async () => json({
    code: 0,
    result: {
      season_title: '测试番剧',
      episodes: [
        { id: 5001, cid: 6001, title: '1', long_title: '序幕', duration: 1440000, badge: '' },
        { id: 5002, cid: 6002, title: '2', long_title: '转折', duration: 1440000, badge: '会员' },
      ],
    },
  });
  const bgGroups = await dl.resolveBatchCatalog({ force: true });
  assert.equal(bgGroups.length, 1);
  assert.equal(bgGroups[0].key, 'bangumi');
  assert.equal(bgGroups[0].items[1].isCurrent, true);
  assert.equal(bgGroups[0].items[1].vipBadge, '会员');
});

test('v1.7.0 · 批量下载队列隔离单集失败、正确选轨并支持仅重试失败项', async () => {
  const { ctx, dl } = setup();
  dl.BATCH_COOLDOWN_MS = 0;

  const items = [
    { id: 'e1', badge: 'P1', title: '第一集', meta: { kind: 'video', bvid: 'BV1', cid: 1, title: '课程', partTitle: 'P01_第一集', duration: 10 } },
    { id: 'e2', badge: 'P2', title: '第二集', meta: { kind: 'video', bvid: 'BV1', cid: 2, title: '课程', partTitle: 'P02_第二集', duration: 10 } },
    { id: 'e3', badge: 'P3', title: '第三集', meta: { kind: 'video', bvid: 'BV1', cid: 3, title: '课程', partTitle: 'P03_第三集', duration: 10 } },
  ];
  dl.batch.groups = [{ key: 'pages', label: '分P列表 (3)', title: '课程', items }];
  dl.batch.activeGroupKey = 'pages';
  dl.batch.selectedIds = new Set(['e1', 'e2', 'e3']);
  dl.batch.mode = 'merged';
  dl.batch.targetQn = 'best';

  let failE2 = true;
  const fetchedCids = [];
  const savedFiles = [];
  dl.fetchPlayStreams = async (meta) => {
    fetchedCids.push(meta.cid);
    if (meta.cid === 2 && failE2) throw new Error('模拟 P2 临时网络失败');
    return {
      dash: {
        duration: 10,
        video: [{ id: 80, codecid: 7, bandwidth: 1000, baseUrl: `https://cdn.test/v_${meta.cid}.m4s` }],
        audio: [{ id: 30280, bandwidth: 192000, baseUrl: `https://cdn.test/a_${meta.cid}.m4s` }],
        flac: { audio: { id: 30251, bandwidth: 900000, baseUrl: `https://cdn.test/f_${meta.cid}.flac` } },
      },
      directMp4: null,
    };
  };
  const downloadedUrls = [];
  dl.downloadBinaryWithFallback = async (urls) => {
    downloadedUrls.push(urls[0]);
    return new Uint8Array([1, 2, 3, 4]).buffer;
  };
  ctx.api.Fmp4Muxer.muxInWorker = async (v, a) => ({ chunks: [new Uint8Array(v), new Uint8Array(a)], totalBytes: 8, usedWorker: false });
  dl.saveChunksToDisk = async (_chunks, filename) => {
    savedFiles.push(filename);
    return 'blob';
  };

  await dl.startBatchDownload({ retryFailedOnly: false });
  assert.equal(dl.batch.doneCount, 2);
  assert.equal(dl.batch.failCount, 1);
  assert.equal(dl.batch.itemStates.e1.status, 'done');
  assert.equal(dl.batch.itemStates.e2.status, 'error');
  assert.equal(dl.batch.itemStates.e3.status, 'done');
  // 合并 MP4 模式必须选择 M4A (.m4s) 而非 Hi-Res FLAC (30251)
  assert.ok(downloadedUrls.every((u) => !u.endsWith('.flac')), '合并 MP4 时不应将 FLAC 混入 fMP4');

  // 仅重试失败项：只应拉取 cid=2
  fetchedCids.length = 0;
  failE2 = false;
  await dl.startBatchDownload({ retryFailedOnly: true });
  assert.deepEqual(fetchedCids, [2]);
  assert.equal(dl.batch.itemStates.e2.status, 'done');

  // 纯音频 + best 偏好应选择 Hi-Res FLAC (30251)
  const parsed = dl.parsePlayStreams(items[0].meta, await dl.fetchPlayStreams(items[0].meta));
  const audioChoice = dl.pickBatchStreams(parsed, { mode: 'audio', audioPref: 'best' });
  assert.equal(audioChoice.audio.ext, 'flac');
});

test('v1.7.0 · 批量下载中途取消后立即停止且不拉取后续分集', async () => {
  const { dl } = setup();
  dl.BATCH_COOLDOWN_MS = 0;
  const items = [
    { id: 'c1', badge: 'P1', title: '1', meta: { kind: 'video', bvid: 'BV1', cid: 11, title: 'T', partTitle: 'P01', duration: 10 } },
    { id: 'c2', badge: 'P2', title: '2', meta: { kind: 'video', bvid: 'BV1', cid: 12, title: 'T', partTitle: 'P02', duration: 10 } },
  ];
  dl.batch.groups = [{ key: 'pages', label: '分P列表 (2)', title: 'T', items }];
  dl.batch.activeGroupKey = 'pages';
  dl.batch.selectedIds = new Set(['c1', 'c2']);
  dl.batch.mode = 'audio';
  dl.batch.audioPref = '192k';

  const fetchedCids = [];
  dl.fetchPlayStreams = async (meta) => {
    fetchedCids.push(meta.cid);
    return {
      dash: { duration: 10, audio: [{ id: 30280, bandwidth: 192000, baseUrl: 'https://cdn.test/a.m4s' }] },
      directMp4: null,
    };
  };
  dl.downloadBinaryWithFallback = async (_urls, _p, signal) => {
    dl.abortCurrent();
    if (signal?.aborted) throw new Error('__ABORTED__');
    return new Uint8Array([1, 2]).buffer;
  };
  dl.saveChunksToDisk = async () => 'blob';

  await dl.startBatchDownload();
  assert.deepEqual(fetchedCids, [11]);
  assert.equal(dl.batch.itemStates.c1.status, 'cancelled');
  assert.equal(dl.batch.itemStates.c2.status, 'cancelled');
  assert.equal(dl.batch.running, false);
});

test('定时主题 · 同日、跨日、首尾分钟、等时暂停和异常配置', () => {
  const { ctx, store } = setup();
  const theme = ctx.api.ThemePack;
  const preset = (h, m) => theme.getEffectivePreset(store.getSettings(), new Date(2026, 1, 2, h, m));
  store.saveSettings({ glassPreset: 'sakura', glassAutoNight: true, glassNightStart: '20:35', glassNightEnd: '06:15' });
  assert.equal(preset(20, 34), 'sakura');
  assert.equal(preset(20, 35), 'midnight');
  assert.equal(preset(0, 0), 'midnight');
  assert.equal(preset(6, 15), 'sakura');
  store.saveSettings({ glassNightStart: '05:30' });
  assert.equal(preset(5, 30), 'midnight');
  assert.equal(preset(7, 0), 'sakura');
  store.saveSettings({ glassNightStart: '06:15' });
  assert.equal(preset(6, 15), 'sakura');
  store.saveSettings({ glassNightStart: '24:00', glassNightEnd: '07:60', hidePillFullscreen: 'false' });
  assert.equal(store.getSettings().glassNightStart, '22:00');
  assert.equal(store.getSettings().glassNightEnd, '07:00');
  assert.equal(store.getSettings().hidePillFullscreen, true);
});
