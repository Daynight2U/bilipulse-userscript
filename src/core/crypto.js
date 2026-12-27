  // ============================================================================
  // 3.5 纯 JS RFC-1321 MD5 + B 站 WBI 签名引擎 (供高清音视频流解析)
  // ============================================================================
  const WbiSigner = (function () {
    const MIXIN_KEY_ENC_TAB = [
      46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
      33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
      61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62,
      11, 36, 20, 34, 44, 52,
    ];

    const MD5_S = [
      7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
      5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
      4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
      6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const MD5_K = new Uint32Array(64);
    for (let i = 0; i < 64; i++) {
      MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
    }

    function md5(str) {
      const msg = new TextEncoder().encode(String(str));
      const bitLen = msg.length * 8;
      const padLen = ((56 - ((msg.length + 1) % 64)) + 64) % 64;
      const buf = new Uint8Array(msg.length + 1 + padLen + 8);
      buf.set(msg, 0);
      buf[msg.length] = 0x80;
      const view = new DataView(buf.buffer);
      view.setUint32(buf.length - 8, bitLen >>> 0, true);
      view.setUint32(buf.length - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

      let a0 = 0x67452301 >>> 0;
      let b0 = 0xefcdab89 >>> 0;
      let c0 = 0x98badcfe >>> 0;
      let d0 = 0x10325476 >>> 0;
      const M = new Uint32Array(16);

      for (let off = 0; off < buf.length; off += 64) {
        for (let j = 0; j < 16; j++) {
          M[j] = view.getUint32(off + j * 4, true);
        }
        let A = a0, B = b0, C = c0, D = d0;
        for (let i = 0; i < 64; i++) {
          let F = 0, g = 0;
          if (i < 16) {
            F = (B & C) | (~B & D);
            g = i;
          } else if (i < 32) {
            F = (D & B) | (~D & C);
            g = (5 * i + 1) & 15;
          } else if (i < 48) {
            F = B ^ C ^ D;
            g = (3 * i + 5) & 15;
          } else {
            F = C ^ (B | ~D);
            g = (7 * i) & 15;
          }
          const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
          const rot = ((sum << MD5_S[i]) | (sum >>> (32 - MD5_S[i]))) >>> 0;
          A = D;
          D = C;
          C = B;
          B = (B + rot) >>> 0;
        }
        a0 = (a0 + A) >>> 0;
        b0 = (b0 + B) >>> 0;
        c0 = (c0 + C) >>> 0;
        d0 = (d0 + D) >>> 0;
      }

      const out = new Uint8Array(16);
      const ov = new DataView(out.buffer);
      ov.setUint32(0, a0, true);
      ov.setUint32(4, b0, true);
      ov.setUint32(8, c0, true);
      ov.setUint32(12, d0, true);
      return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    function getMixinKey(orig) {
      let s = '';
      for (const idx of MIXIN_KEY_ENC_TAB) {
        s += orig[idx] || '';
      }
      return s.slice(0, 32);
    }

    function signParams(params, imgKey, subKey, customWts = null) {
      const mixinKey = getMixinKey(imgKey + subKey);
      const wts = customWts !== null ? Number(customWts) : Math.round(Date.now() / 1000);
      const merged = Object.assign({}, params, { wts });
      const keys = Object.keys(merged).sort();
      const parts = [];
      for (const k of keys) {
        const raw = merged[k];
        if (raw === undefined || raw === null) continue;
        const cleanVal = String(raw).replace(/[!'()*]/g, '');
        parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(cleanVal)}`);
      }
      const query = parts.join('&');
      const wRid = md5(query + mixinKey);
      return `${query}&w_rid=${wRid}`;
    }

    return { md5, getMixinKey, signParams };
  })();
