import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scriptPath = path.resolve(__dirname, '..', 'bilipulse.user.js');
const source = fs.readFileSync(scriptPath, 'utf8');

// 1. 在隔离 VM 中加载脚本并捕获内部模块钩子
let exported = null;
const sandbox = {
  console,
  URL,
  URLSearchParams,
  TextEncoder,
  Uint8Array,
  Uint32Array,
  DataView,
  Set,
  Map,
  Math,
  Date,
  Number,
  String,
  Array,
  Object,
  Boolean,
  Error,
  RegExp,
  JSON,
  Promise,
  AbortController,
  setTimeout,
  parseFloat,
  parseInt,
  isFinite,
  encodeURIComponent,
  decodeURIComponent,
  __BILIPULSE_TEST_HOOK__(mods) {
    exported = mods;
  },
};
sandbox.globalThis = sandbox;

vm.runInNewContext(source, sandbox, { filename: 'bilipulse.user.js' });
assert.ok(exported, '脚本应成功加载并暴露测试钩子模块');

const {
  QRCodeEngine,
  CookieParser,
  SpeedUtils,
  HotkeyUtils,
  UrlCleaner,
  WbiSigner,
  Fmp4Muxer,
  ThemePack,
  PageEnhancer,
  GLASS_PRESETS,
  DEFAULT_HOTKEYS,
  DEFAULT_SETTINGS,
  formatTime,
} = exported;

// ============================================================================
// 独立 ISO/IEC 18004 QR 解码与 Reed-Solomon 伴随式校验器
// ============================================================================
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

const ALIGN_MAP = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

const SPEC_MAP = {
  '1_M': [16, 10, 1, 16, 0, 0],
  '2_M': [28, 16, 1, 28, 0, 0],
  '3_M': [44, 26, 1, 44, 0, 0],
  '4_M': [64, 18, 2, 32, 0, 0],
  '5_M': [86, 24, 2, 43, 0, 0],
  '6_M': [108, 16, 4, 27, 0, 0],
  '7_M': [124, 18, 4, 31, 0, 0],
  '8_M': [154, 22, 2, 38, 2, 39],
  '9_M': [182, 22, 3, 36, 2, 37],
  '10_M': [216, 26, 4, 43, 1, 44],
  '10_L': [274, 18, 2, 68, 2, 69],
};

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: throw new Error(`Unknown mask ${mask}`);
  }
}

function verifyAndDecodeQr(qr) {
  const { size, version, ecLevel, mask, modules } = qr;
  assert.equal(size, 17 + 4 * version, '矩阵尺寸应等于 17 + 4*version');

  // 1) 验证三个定位图案 Finder Patterns
  const checkFinder = (top, left) => {
    for (let dr = 0; dr < 7; dr++) {
      for (let dc = 0; dc < 7; dc++) {
        const expected =
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) ? 1 : 0;
        assert.equal(modules[top + dr][left + dc], expected, `Finder mismatch at (${top + dr},${left + dc})`);
      }
    }
  };
  checkFinder(0, 0);
  checkFinder(0, size - 7);
  checkFinder(size - 7, 0);

  // 2) 验证时序图案 Timing Patterns & 暗模块 Dark Module
  for (let i = 8; i < size - 8; i++) {
    assert.equal(modules[6][i], i % 2 === 0 ? 1 : 0, `Horizontal timing mismatch at col ${i}`);
    assert.equal(modules[i][6], i % 2 === 0 ? 1 : 0, `Vertical timing mismatch at row ${i}`);
  }
  assert.equal(modules[4 * version + 9][8], 1, 'Dark module must be 1');

  // 3) 验证两份 15 位格式信息完全一致且符合 BCH(15,5) ^ 0x5412
  const topLeftCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  const secondCoords = [
    [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
    [size - 5, 8], [size - 6, 8], [size - 7, 8],
    [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5],
    [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
  ];
  let fmt1 = 0, fmt2 = 0;
  for (let i = 0; i < 15; i++) {
    fmt1 = (fmt1 << 1) | modules[topLeftCoords[i][0]][topLeftCoords[i][1]];
    fmt2 = (fmt2 << 1) | modules[secondCoords[i][0]][secondCoords[i][1]];
  }
  assert.equal(fmt1, fmt2, '两份格式信息必须完全一致');
  const unmaskedFmt = fmt1 ^ 0x5412;
  const decodedEcBits = (unmaskedFmt >>> 13) & 0b11;
  const decodedMask = (unmaskedFmt >>> 10) & 0b111;
  assert.equal(decodedMask, mask, '解码出的 Mask 必须与编码一致');
  assert.equal(decodedEcBits, ecLevel === 'M' ? 0b00 : 0b01, '解码出的 EC 等级必须一致');
  // 校验格式信息 BCH 余数 == 0
  let fmtRem = unmaskedFmt;
  for (let i = 14; i >= 10; i--) {
    if ((fmtRem >>> i) & 1) fmtRem ^= 0x537 << (i - 10);
  }
  assert.equal(fmtRem, 0, '格式信息 BCH(15,5) 校验余数必须为 0');

  // 4) 若 V >= 7，验证两份 18 位版本信息完全一致且 BCH(18,6) 余数 == 0
  if (version >= 7) {
    let verTR = 0, verBL = 0;
    for (let i = 17; i >= 0; i--) {
      const a = Math.floor(i / 3);
      const b = (i % 3) + size - 11;
      verTR = (verTR << 1) | modules[a][b];
      verBL = (verBL << 1) | modules[b][a];
    }
    assert.equal(verTR, verBL, '两份版本信息必须完全一致');
    assert.equal(verTR >>> 12, version, '版本信息高 6 位必须等于 version');
    let verRem = verTR;
    for (let i = 17; i >= 12; i--) {
      if ((verRem >>> i) & 1) verRem ^= 0x1f25 << (i - 12);
    }
    assert.equal(verRem, 0, '版本信息 BCH(18,6) 校验余数必须为 0');
  }

  // 5) 重建功能模块掩码，按 ISO 蛇形顺序提取数据比特并解掩码
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
  const markRect = (r0, c0, r1, c1) => {
    for (let r = Math.max(0, r0); r <= Math.min(size - 1, r1); r++) {
      for (let c = Math.max(0, c0); c <= Math.min(size - 1, c1); c++) {
        isFunc[r][c] = 1;
      }
    }
  };
  markRect(0, 0, 8, 8);
  markRect(0, size - 8, 8, size - 1);
  markRect(size - 8, 0, size - 1, 8);
  for (let i = 0; i < size; i++) {
    isFunc[6][i] = 1;
    isFunc[i][6] = 1;
  }
  for (const cr of ALIGN_MAP[version]) {
    for (const cc of ALIGN_MAP[version]) {
      if ((cr <= 8 && cc <= 8) || (cr <= 8 && cc >= size - 9) || (cr >= size - 9 && cc <= 8)) continue;
      markRect(cr - 2, cc - 2, cr + 2, cc + 2);
    }
  }
  if (version >= 7) {
    markRect(0, size - 11, 5, size - 9);
    markRect(size - 11, 0, size - 9, 5);
  }

  const bits = [];
  let upward = true;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = rightCol - dx;
        if (!isFunc[r][c]) {
          const bit = modules[r][c] ^ (maskBit(mask, r, c) ? 1 : 0);
          bits.push(bit);
        }
      }
    }
    upward = !upward;
  }

  const spec = SPEC_MAP[`${version}_${ecLevel}`];
  assert.ok(spec, `应存在版本规格 ${version}_${ecLevel}`);
  const [totalDataCW, ecPerBlock, g1Blocks, g1DataLen, g2Blocks, g2DataLen] = spec;
  const totalBlocks = g1Blocks + g2Blocks;
  const totalCW = totalDataCW + totalBlocks * ecPerBlock;

  const codewords = [];
  for (let i = 0; i < totalCW; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    codewords.push(val);
  }

  // 6) 反交织回各 RS 块，并对每个块进行完整 Reed-Solomon 伴随式校验
  const dataBlocks = [];
  const ecBlocks = [];
  for (let i = 0; i < g1Blocks; i++) {
    dataBlocks.push(new Array(g1DataLen));
    ecBlocks.push(new Array(ecPerBlock));
  }
  for (let i = 0; i < g2Blocks; i++) {
    dataBlocks.push(new Array(g2DataLen));
    ecBlocks.push(new Array(ecPerBlock));
  }

  let idx = 0;
  const maxDataLen = Math.max(g1DataLen, g2DataLen);
  for (let col = 0; col < maxDataLen; col++) {
    for (let b = 0; b < totalBlocks; b++) {
      if (col < dataBlocks[b].length) dataBlocks[b][col] = codewords[idx++];
    }
  }
  for (let col = 0; col < ecPerBlock; col++) {
    for (let b = 0; b < totalBlocks; b++) {
      ecBlocks[b][col] = codewords[idx++];
    }
  }

  // 验证每个 RS 块的全部 ecPerBlock 个伴随式 S_j = P(alpha^j) == 0
  for (let b = 0; b < totalBlocks; b++) {
    const fullBlock = [...dataBlocks[b], ...ecBlocks[b]];
    for (let j = 0; j < ecPerBlock; j++) {
      const root = GF_EXP[j];
      let evalVal = 0;
      for (const coeff of fullBlock) {
        evalVal = gfMul(evalVal, root) ^ coeff;
      }
      assert.equal(evalVal, 0, `Block ${b} syndrome S_${j} 必须为 0`);
    }
  }

  // 7) 解析 Byte 模式数据流，还原原始字符串
  const rawDataBits = [];
  for (const block of dataBlocks) {
    for (const cw of block) {
      for (let i = 7; i >= 0; i--) rawDataBits.push((cw >>> i) & 1);
    }
  }
  let ptr = 0;
  const readBits = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = (v << 1) | rawDataBits[ptr++];
    return v;
  };
  const mode = readBits(4);
  assert.equal(mode, 0b0100, '编码模式应为 Byte (0100)');
  const charCount = readBits(version <= 9 ? 8 : 16);
  const outBytes = new Uint8Array(charCount);
  for (let i = 0; i < charCount; i++) outBytes[i] = readBits(8);
  return new TextDecoder().decode(outBytes);
}

// 核对官方 ISO/IEC 18004 Annex C (Format Info) 与 Annex D (Version Info) 标准常量
assert.equal(QRCodeEngine.computeFormatBits(0b00, 0), 0x5412, 'ISO Table C.1: M/mask0 = 0x5412');
assert.equal(QRCodeEngine.computeFormatBits(0b00, 2), 0x5e7c, 'ISO Table C.1: M/mask2 = 0x5E7C');
assert.equal(QRCodeEngine.computeFormatBits(0b01, 0), 0x77c4, 'ISO Table C.1: L/mask0 = 0x77C4');
assert.equal(QRCodeEngine.computeVersionBits(7), 0x07c94, 'ISO Table D.1: Version 7 = 0x07C94');
assert.equal(QRCodeEngine.computeVersionBits(8), 0x085bc, 'ISO Table D.1: Version 8 = 0x085BC');
assert.equal(QRCodeEngine.computeVersionBits(9), 0x09a99, 'ISO Table D.1: Version 9 = 0x09A99');
assert.equal(QRCodeEngine.computeVersionBits(10), 0x0a4d3, 'ISO Table D.1: Version 10 = 0x0A4D3');
console.log('  [PASS] ISO/IEC 18004 Table C.1 & Table D.1 reference constants');

// 运行 QR 编码 + 独立解码往返测试
const qrTestCases = [
  'HELLO WORLD',
  'https://www.bilibili.com/',
  'https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1&qrcode_key=8587cf8106a0b863c46d6bab913537f6&from=',
  'https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1&qrcode_key=0123456789abcdef0123456789abcdef&from=web&extra=' + 'x'.repeat(80),
  'https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1&qrcode_key=0123456789abcdef0123456789abcdef&from=web&long=' + 'y'.repeat(140),
];

for (const sample of qrTestCases) {
  const qr = QRCodeEngine.encode(sample);
  const decoded = verifyAndDecodeQr(qr);
  assert.equal(decoded, sample, `QR 编解码往返必须 100% 匹配 (len=${sample.length}, V${qr.version}${qr.ecLevel})`);
  console.log(`  [PASS] QR V${qr.version}${qr.ecLevel} (mask ${qr.mask}, ${qr.size}x${qr.size}) len=${sample.length} -> RS syndromes 0 & exact decode`);
}

// ============================================================================
// 测试 Cookie 解析器
// ============================================================================
const rawSetCookie = [
  'content-type: application/json; charset=utf-8',
  'set-cookie: SESSDATA=abc123%2C1799999999%2Cxyz*99; Domain=.bilibili.com; Path=/; HttpOnly; Secure',
  'Set-Cookie: bili_jct=csrf_token_987654; Domain=.bilibili.com; Path=/',
  'Set-Cookie: DedeUserID=43210001; Domain=.bilibili.com; Path=/',
  'Set-Cookie: DedeUserID__ckMd5=deadbeef12345678; Domain=.bilibili.com; Path=/',
  'Set-Cookie: sid=sid_abcde; Domain=.bilibili.com; Path=/',
  'Set-Cookie: unrelated_cookie=ignored; Domain=.bilibili.com',
].join('\r\n');

const parsedHeaders = CookieParser.parseSetCookieHeaders(rawSetCookie);
assert.equal(parsedHeaders.SESSDATA, 'abc123%2C1799999999%2Cxyz*99');
assert.equal(parsedHeaders.bili_jct, 'csrf_token_987654');
assert.equal(parsedHeaders.DedeUserID, '43210001');
assert.equal(parsedHeaders.DedeUserID__ckMd5, 'deadbeef12345678');
assert.equal(parsedHeaders.sid, 'sid_abcde');
assert.equal(parsedHeaders.unrelated_cookie, undefined);

const pollUrl = 'https://passport.biligame.com/x/passport-login/web/crossDomain?DedeUserID=88888&DedeUserID__ckMd5=md5val&Expires=15552000&SESSDATA=sess%252Cval&bili_jct=jctval&gourl=https%3A%2F%2Fwww.bilibili.com';
const parsedUrl = CookieParser.parsePollUrlCookies(pollUrl);
assert.equal(parsedUrl.DedeUserID, '88888');
assert.equal(parsedUrl.SESSDATA, 'sess%2Cval');
assert.equal(parsedUrl.bili_jct, 'jctval');

const manualStr = 'Cookie: buvid3=ignore; SESSDATA=my_sess=1; bili_jct=my_jct; DedeUserID=12345';
const parsedManual = CookieParser.parseManualCookieString(manualStr);
assert.equal(parsedManual.SESSDATA, 'my_sess=1');
assert.equal(parsedManual.bili_jct, 'my_jct');
assert.equal(parsedManual.DedeUserID, '12345');
console.log('  [PASS] CookieParser (Set-Cookie / poll data.url / manual string)');

// ============================================================================
// 测试倍速工具 & URL 净化器 & 时间格式化
// ============================================================================
assert.equal(SpeedUtils.clamp(0.01), 0.1);
assert.equal(SpeedUtils.clamp(99), 16.0);
assert.equal(SpeedUtils.clamp(2.345), 2.35);
assert.equal(SpeedUtils.format(2), '2.0x');
assert.equal(SpeedUtils.format(2.25), '2.25x');
assert.equal(SpeedUtils.format(1.5), '1.5x');
assert.deepEqual(SpeedUtils.normalizePresets([3, 2.5, 0.5, 3]), [0.5, 1, 2.5, 3]);

const dirtyUrl = 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&spm_id_from=333.1007.tianma.1-1-1.click&vd_source=abc123&utm_source=test';
assert.equal(UrlCleaner.clean(dirtyUrl), 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2');
assert.equal(UrlCleaner.clean(dirtyUrl, 125.9), 'https://www.bilibili.com/video/BV1xx411c7mD/?p=2&t=125');
assert.equal(UrlCleaner.getVideoKey({ pathname: '/video/BV1xx411c7mD/', search: '?p=3' }), 'BV1xx411c7mD_p3');
assert.equal(UrlCleaner.getVideoKey({ pathname: '/bangumi/play/ep123456', search: '' }), 'ep123456');

assert.equal(formatTime(65), '01:05');
assert.equal(formatTime(3661), '1:01:01');
console.log('  [PASS] SpeedUtils, UrlCleaner, formatTime');

// ============================================================================
// 测试 RFC-1321 MD5 与 B 站 WBI 签名
// ============================================================================
for (const txt of ['', 'a', 'abc', 'message digest', 'abcdefghijklmnopqrstuvwxyz', '哔哩哔哩BiliPulse2026', 'x'.repeat(200)]) {
  const expected = crypto.createHash('md5').update(txt, 'utf8').digest('hex');
  assert.equal(WbiSigner.md5(txt), expected, `MD5 mismatch for len=${txt.length}`);
}

const sampleImgKey = '7cd084941338484aae1ad9425b84077c';
const sampleSubKey = '4932caff0ff746eab6f01bf08b70ac45';
const signed = WbiSigner.signParams({ bvid: 'BV1xx411c7mD', cid: 123456, fnval: 4048, qn: 127 }, sampleImgKey, sampleSubKey, 1700000000);
assert.ok(signed.includes('bvid=BV1xx411c7mD'));
assert.ok(signed.includes('wts=1700000000'));
const wRidMatch = signed.match(/&w_rid=([0-9a-f]{32})$/);
assert.ok(wRidMatch, 'WBI 签名必须生成 32 位十六进制 w_rid');
const expectedMixin = WbiSigner.getMixinKey(sampleImgKey + sampleSubKey);
assert.equal(expectedMixin.length, 32);
const baseQuery = signed.replace(/&w_rid=[0-9a-f]{32}$/, '');
const refRid = crypto.createHash('md5').update(baseQuery + expectedMixin, 'utf8').digest('hex');
assert.equal(wRidMatch[1], refRid, 'WBI w_rid 必须与独立 Node crypto MD5 完全一致');
console.log('  [PASS] WbiSigner (RFC-1321 MD5 & Bilibili WBI w_rid)');

// ============================================================================
// 测试圆角毛玻璃美化包 CSS 生成与安全过滤
// ============================================================================
assert.equal(ThemePack.buildCss({ ...DEFAULT_SETTINGS, glassEnabled: false }), '');
for (const presetId of Object.keys(GLASS_PRESETS)) {
  const css = ThemePack.buildCss({
    ...DEFAULT_SETTINGS,
    glassEnabled: true,
    glassPreset: presetId,
    glassRadius: 20,
    glassBlur: 22,
    glassOpacity: 68,
    glassWallpaperUrl: presetId === 'custom' ? 'https://example.com/bg.jpg' : '',
    glassDarkTone: presetId === 'custom',
  });
  assert.ok(css.includes('--bp-glass-r: 20px;'), `Preset ${presetId} should apply radius`);
  assert.ok(css.includes('--bp-glass-blur: 22px;'), `Preset ${presetId} should apply blur`);
  assert.ok(css.includes('backdrop-filter: blur(var(--bp-glass-blur))'), `Preset ${presetId} should apply glass blur`);
  assert.ok(css.includes('.bpx-player-container[data-screen="full"]'), `Preset ${presetId} must reset fullscreen border-radius`);
  assert.ok(css.includes('clip-path: inset(0 round var(--bp-glass-r) var(--bp-glass-r) 0 0)'), `Preset ${presetId} must clip GPU video top corners`);
  assert.ok(css.includes('clip-path: none !important;'), `Preset ${presetId} must reset clip-path in fullscreen`);
  assert.ok(css.includes('.search-input-wrap .search-panel') && css.includes('z-index: 2600 !important;'), `Preset ${presetId} must keep search dropdown above result cards`);
  assert.ok(css.includes('.message-bgc') && css.includes('.message-aside') && css.includes('[class^="_IM_"]'), `Preset ${presetId} must adapt message.bilibili.com system & whisper pages`);
  if (presetId === 'midnight' || presetId === 'custom') {
    assert.ok(css.includes('--text1: #f3f4f6 !important;'), `Dark preset ${presetId} should remap Bilibili dark tokens`);
    assert.ok(css.includes('--bg1_rgb: 18, 22, 34 !important;'), `Dark preset ${presetId} must override --bg1_rgb for rgba() sidebars`);
  }
  if (presetId === 'custom') {
    assert.ok(css.includes('url("https://example.com/bg.jpg")'), 'Custom wallpaper URL should be rendered');
  }
}
const xssCss = ThemePack.buildCss({
  ...DEFAULT_SETTINGS,
  glassEnabled: true,
  glassPreset: 'custom',
  glassWallpaperUrl: 'javascript:alert(1)',
});
assert.ok(!xssCss.includes('javascript:'), 'ThemePack must reject javascript: wallpaper URLs');

// 性能分级 / 夜间自动极夜 / 按站点禁用校验
const minCss = ThemePack.buildCss({ ...DEFAULT_SETTINGS, glassEnabled: true, glassPreset: 'sakura', glassPerfTier: 'minimal' });
assert.ok(minCss.length > 0, 'minimal tier should still render rounded theme');
assert.ok(!/backdrop-filter\s*:/i.test(minCss), 'minimal tier must strip all backdrop-filter declarations');
const balCss = ThemePack.buildCss({ ...DEFAULT_SETTINGS, glassEnabled: true, glassPreset: 'sakura', glassPerfTier: 'balanced', glassBlur: 28 });
assert.ok(balCss.includes('--bp-glass-blur: 10px;'), 'balanced tier should cap blur at 10px');
const nightCss = ThemePack.buildCss(
  { ...DEFAULT_SETTINGS, glassEnabled: true, glassPreset: 'sakura', glassAutoNight: true },
  { now: new Date('2026-12-27T23:30:00') }
);
assert.ok(nightCss.includes('(midnight /'), 'auto-night should switch to midnight at 23:30');
const dayCss = ThemePack.buildCss(
  { ...DEFAULT_SETTINGS, glassEnabled: true, glassPreset: 'sakura', glassAutoNight: true },
  { now: new Date('2026-12-27T14:00:00') }
);
assert.ok(dayCss.includes('(sakura /'), 'auto-night should keep sakura at 14:00');
const disabledHostCss = ThemePack.buildCss(
  { ...DEFAULT_SETTINGS, glassEnabled: true, glassDisabledHosts: ['live.bilibili.com'] },
  { hostname: 'live.bilibili.com' }
);
assert.equal(disabledHostCss, '', 'per-site disable must suppress CSS on matching host');

// 二级/衍生页面美化规则与 @match 校验
assert.ok(source.includes('// @match        https://www.biligame.com/*'), 'header must match www.biligame.com');
assert.ok(source.includes('// @match        https://*.biligame.com/*'), 'header must match *.biligame.com');
const darkSecCss = ThemePack.buildCss({ ...DEFAULT_SETTINGS, glassEnabled: true, glassPreset: 'midnight' });
for (const token of [
  '--v_bg1:', '--v_text1: #f3f4f6 !important;',
  '#blive-home', '.link-navbar-wrap', 'input.nav-search-content', 'nav[aria-label="直播分区"]', '#head-info-vm',
  '#biliGameHeader', '#home-v2-content', '.game-card.theme-light',
  '.nav-header-wrapper', '.project-list-item',
  'nav.fixed.bg-surface', 'input#keyword-search',
  '.home-v3-app-container', '.popular-container .video-card', '.classroom-wrapper li.block-list-item',
]) {
  assert.ok(darkSecCss.includes(token), `ThemePack midnight CSS missing secondary page rule: ${token}`);
}
console.log('  [PASS] ThemePack (5 presets, perf tiers, auto-night, per-host disable, secondary pages, URL sanitization)');

// ============================================================================
// 真实 FFmpeg + FFprobe 端到端二进制验证：纯 JS fMP4 音视频无损合并器
// ============================================================================
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bilipulse-mux-'));
try {
  const vFile = path.join(tmpDir, 'video.m4s');
  const aFile = path.join(tmpDir, 'audio.m4s');
  const outFile = path.join(tmpDir, 'merged.mp4');

  // 使用 FFmpeg 生成真实的 B 站风格 DASH 分段视频 (.m4s) 与分段音频 (.m4s)
  execFileSync(
    'ffmpeg',
    [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=2.5',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      '-f', 'mp4', vFile,
    ],
    { stdio: 'pipe' }
  );
  execFileSync(
    'ffmpeg',
    [
      '-y', '-v', 'error',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=2.5',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      '-f', 'mp4', aFile,
    ],
    { stdio: 'pipe' }
  );

  const vBuf = new Uint8Array(fs.readFileSync(vFile));
  const aBuf = new Uint8Array(fs.readFileSync(aFile));

  // 调用我们脚本内置的纯 JS Fmp4Muxer 进行无损合并
  const merged = Fmp4Muxer.mux(vBuf, aBuf);
  assert.ok(merged.byteLength > vBuf.byteLength + aBuf.byteLength - 4096, '合并后 MP4 体积应合理');
  fs.writeFileSync(outFile, merged);

  // 1) 使用 ffprobe 验证轨道信息与时长
  const probeRaw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', outFile],
    { encoding: 'utf8' }
  );
  const probe = JSON.parse(probeRaw);
  const vStream = probe.streams.find((s) => s.codec_type === 'video');
  const aStream = probe.streams.find((s) => s.codec_type === 'audio');
  assert.ok(vStream, '合并后的 MP4 必须包含有效视频流');
  assert.ok(aStream, '合并后的 MP4 必须包含有效音频流');
  assert.equal(vStream.codec_name, 'h264');
  assert.equal(vStream.width, 320);
  assert.equal(vStream.height, 240);
  assert.equal(aStream.codec_name, 'aac');
  assert.equal(Number(aStream.sample_rate), 44100);
  assert.ok(Number(probe.format.duration) >= 2.0, `合并视频时长应 >= 2.0s, got ${probe.format.duration}`);

  // 2) 使用 ffmpeg 全帧完整解码校验：确保 0 解码错误、0 时间戳损坏
  const decodeStderr = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', outFile, '-f', 'null', '-'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  assert.equal(decodeStderr.trim(), '', 'FFmpeg 全帧解码校验应无任何报错');

  // 3) 验证异步零拷贝分片 muxAsync 产出与同步 mux 完全逐字节一致，且支持 AbortController 取消
  const progressEvents = [];
  const asyncRes = await Fmp4Muxer.muxAsync(vBuf, aBuf, {
    onProgress: (p) => progressEvents.push(p),
  });
  const asyncConcat = Buffer.concat(asyncRes.chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  assert.equal(asyncRes.totalBytes, merged.byteLength, 'muxAsync totalBytes must match sync mux');
  assert.ok(asyncConcat.equals(Buffer.from(merged)), 'muxAsync output bytes must match sync mux identically');
  assert.equal(progressEvents.at(-1), 100, 'muxAsync should reach 100% progress');

  const abortedCtl = new AbortController();
  abortedCtl.abort();
  await assert.rejects(() => Fmp4Muxer.muxAsync(vBuf, aBuf, { signal: abortedCtl.signal }), /__ABORTED__/);

  // 4) 验证 muxInWorker 在无 Worker 环境下优雅回退至 muxAsync 且字节完全一致
  const workerRes = await Fmp4Muxer.muxInWorker(vBuf, aBuf);
  const workerConcat = Buffer.concat(workerRes.chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  assert.equal(workerRes.usedWorker, false);
  assert.equal(workerRes.totalBytes, merged.byteLength);
  assert.ok(workerConcat.equals(Buffer.from(merged)));
  await assert.rejects(() => Fmp4Muxer.muxInWorker(vBuf, aBuf, { signal: abortedCtl.signal }), /__ABORTED__/);

  console.log(
    `  [PASS] Fmp4Muxer REAL binary muxing + async/worker fallback & abort (${vStream.codec_name} ${vStream.width}x${vStream.height} + ${aStream.codec_name} ${aStream.sample_rate}Hz, duration=${Number(probe.format.duration).toFixed(2)}s, 0 decode errors)`
  );
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// 5) HotkeyUtils 规范化、匹配、标签与冲突检测
assert.equal(HotkeyUtils.normalizeCombo('shift+alt+KeyS'), 'Alt+Shift+KeyS');
assert.equal(HotkeyUtils.normalizeCombo('ControlLeft'), '');
assert.equal(HotkeyUtils.formatLabel('Alt+KeyB'), 'Alt+B');
assert.equal(HotkeyUtils.formatLabel('Backquote'), '`');
assert.equal(HotkeyUtils.formatLabel(''), '未绑定');
assert.equal(HotkeyUtils.matches({ code: 'KeyP', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false }, 'Alt+KeyP'), true);
assert.equal(HotkeyUtils.matches({ code: 'KeyP', altKey: false, ctrlKey: false, shiftKey: false, metaKey: false }, 'Alt+KeyP'), false);
assert.equal(HotkeyUtils.detectConflicts(DEFAULT_HOTKEYS, 'Backquote').length, 0);
const dupConflicts = HotkeyUtils.detectConflicts({ ...DEFAULT_HOTKEYS, togglePip: 'KeyC' }, 'KeyZ');
assert.ok(dupConflicts.some((c) => c.combo === 'KeyC' && c.actions.includes('speedUp') && c.actions.includes('togglePip')));
assert.ok(dupConflicts.some((c) => c.combo === 'KeyZ' && c.actions.includes('speedToggle') && c.actions.includes('sprint')));
const reservedConflicts = HotkeyUtils.detectConflicts({ ...DEFAULT_HOTKEYS, toggleDrawer: 'Alt+Digit1' }, 'Backquote');
assert.ok(reservedConflicts.some((c) => c.combo === 'Alt+Digit1' && c.actions.includes('accountQuickSwitch')));
console.log('  [PASS] HotkeyUtils (normalize, match, formatLabel, conflict detection)');

// 6) PageEnhancer 关键词、UP主、正则与异常正则回退
assert.equal(PageEnhancer.matchFilterKeyword('今日【原神】抽卡实况', ['原神']), '原神');
assert.equal(PageEnhancer.matchFilterKeyword('Hello World', ['world']), 'world');
assert.equal(PageEnhancer.matchFilterKeyword('标题内容', ['up:某UP'], '这是某UP的主页'), 'up:某UP');
assert.equal(PageEnhancer.matchFilterKeyword('标题内容', ['up:别人'], '这是某UP的主页'), null);
assert.equal(PageEnhancer.matchFilterKeyword('【直播回放】2026', ['/直播回放|切片/i']), '/直播回放|切片/i');
assert.equal(PageEnhancer.matchFilterKeyword('正常教程视频', ['/直播回放|切片/i']), null);
// 异常正则不应抛错，安全回退为字面匹配
assert.equal(PageEnhancer.matchFilterKeyword('包含 /[unclosed/ 文本', ['/[unclosed/']), '/[unclosed/');
assert.equal(PageEnhancer.matchFilterKeyword('普通文本', ['/[unclosed/']), null);
console.log('  [PASS] PageEnhancer keyword/UP/regex filter & safe invalid-regex fallback');

console.log('\nALL TESTS PASSED!');
