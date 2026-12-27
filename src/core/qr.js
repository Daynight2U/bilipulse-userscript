  // ============================================================================
  // 2. 纯 JS 零依赖 ISO/IEC 18004 二维码生成引擎 (Versions 1~10, ECC M / L)
  //    完全本地渲染，绝不将登录二维码 URL 发送至任何第三方服务器
  // ============================================================================
  const QRCodeEngine = (function () {
    // GF(256) with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    {
      let x = 1;
      for (let i = 0; i < 255; i++) {
        EXP[i] = x;
        LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
      }
      for (let i = 255; i < 512; i++) {
        EXP[i] = EXP[i - 255];
      }
    }

    function gfMul(a, b) {
      if (a === 0 || b === 0) return 0;
      return EXP[LOG[a] + LOG[b]];
    }

    function rsGeneratorPoly(degree) {
      let poly = [1];
      for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = EXP[i];
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsComputeRemainder(data, ecCount) {
      const gen = rsGeneratorPoly(ecCount);
      const rem = new Uint8Array(ecCount);
      for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        for (let j = 0; j < ecCount - 1; j++) {
          rem[j] = rem[j + 1];
        }
        rem[ecCount - 1] = 0;
        if (factor !== 0) {
          for (let j = 0; j < ecCount; j++) {
            rem[j] ^= gfMul(gen[j + 1], factor);
          }
        }
      }
      return rem;
    }

    // [version, ecLevel ('M'|'L'), ecFormatBits, totalDataCodewords, ecPerBlock, g1Blocks, g1DataLen, g2Blocks, g2DataLen]
    const VERSION_SPECS = [
      [1, 'M', 0b00, 16, 10, 1, 16, 0, 0],
      [2, 'M', 0b00, 28, 16, 1, 28, 0, 0],
      [3, 'M', 0b00, 44, 26, 1, 44, 0, 0],
      [4, 'M', 0b00, 64, 18, 2, 32, 0, 0],
      [5, 'M', 0b00, 86, 24, 2, 43, 0, 0],
      [6, 'M', 0b00, 108, 16, 4, 27, 0, 0],
      [7, 'M', 0b00, 124, 18, 4, 31, 0, 0],
      [8, 'M', 0b00, 154, 22, 2, 38, 2, 39],
      [9, 'M', 0b00, 182, 22, 3, 36, 2, 37],
      [10, 'M', 0b00, 216, 26, 4, 43, 1, 44],
      [10, 'L', 0b01, 274, 18, 2, 68, 2, 69],
    ];

    const ALIGNMENT_CENTERS = {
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

    function encodeUtf8(str) {
      if (typeof TextEncoder !== 'undefined') {
        return Array.from(new TextEncoder().encode(str));
      }
      const bytes = [];
      for (let i = 0; i < str.length; i++) {
        let code = str.charCodeAt(i);
        if (code < 0x80) {
          bytes.push(code);
        } else if (code < 0x800) {
          bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
        } else {
          bytes.push(
            0xe0 | (code >> 12),
            0x80 | ((code >> 6) & 0x3f),
            0x80 | (code & 0x3f)
          );
        }
      }
      return bytes;
    }

    function selectSpec(byteLen) {
      for (const spec of VERSION_SPECS) {
        const version = spec[0];
        const totalDataCW = spec[3];
        const countBits = version <= 9 ? 8 : 16;
        const maxBits = totalDataCW * 8;
        const neededBits = 4 + countBits + byteLen * 8;
        if (neededBits <= maxBits) {
          return spec;
        }
      }
      throw new Error('QR payload exceeds max supported length (271 bytes)');
    }

    function buildDataCodewords(bytes, spec) {
      const version = spec[0];
      const totalDataCW = spec[3];
      const countBits = version <= 9 ? 8 : 16;
      const bits = [];

      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) {
          bits.push((val >>> i) & 1);
        }
      };

      // Mode indicator: Byte mode = 0100
      pushBits(0b0100, 4);
      // Character count indicator
      pushBits(bytes.length, countBits);
      // Payload bytes
      for (const b of bytes) {
        pushBits(b, 8);
      }
      // Terminator (up to 4 zero bits)
      const totalBits = totalDataCW * 8;
      const termLen = Math.min(4, totalBits - bits.length);
      pushBits(0, termLen);
      // Pad to byte boundary
      while (bits.length % 8 !== 0) {
        bits.push(0);
      }
      // Convert to codewords
      const codewords = [];
      for (let i = 0; i < bits.length; i += 8) {
        let byte = 0;
        for (let b = 0; b < 8; b++) {
          byte = (byte << 1) | bits[i + b];
        }
        codewords.push(byte);
      }
      // Pad codewords 0xEC, 0x11
      const padBytes = [0xec, 0x11];
      let padIdx = 0;
      while (codewords.length < totalDataCW) {
        codewords.push(padBytes[padIdx & 1]);
        padIdx++;
      }
      return codewords;
    }

    function interleaveBlocks(dataCodewords, spec) {
      const ecPerBlock = spec[4];
      const g1Blocks = spec[5];
      const g1DataLen = spec[6];
      const g2Blocks = spec[7];
      const g2DataLen = spec[8];

      const dataBlocks = [];
      const ecBlocks = [];
      let offset = 0;

      for (let i = 0; i < g1Blocks; i++) {
        const block = dataCodewords.slice(offset, offset + g1DataLen);
        offset += g1DataLen;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeRemainder(block, ecPerBlock));
      }
      for (let i = 0; i < g2Blocks; i++) {
        const block = dataCodewords.slice(offset, offset + g2DataLen);
        offset += g2DataLen;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeRemainder(block, ecPerBlock));
      }

      const finalBytes = [];
      const maxDataLen = Math.max(g1DataLen, g2DataLen);
      for (let col = 0; col < maxDataLen; col++) {
        for (let b = 0; b < dataBlocks.length; b++) {
          if (col < dataBlocks[b].length) {
            finalBytes.push(dataBlocks[b][col]);
          }
        }
      }
      for (let col = 0; col < ecPerBlock; col++) {
        for (let b = 0; b < ecBlocks.length; b++) {
          finalBytes.push(ecBlocks[b][col]);
        }
      }
      return finalBytes;
    }

    function computeFormatBits(ecFormatBits, maskPattern) {
      const data = (ecFormatBits << 3) | maskPattern;
      let rem = data << 10;
      const poly = 0x537;
      for (let i = 14; i >= 10; i--) {
        if ((rem >>> i) & 1) {
          rem ^= poly << (i - 10);
        }
      }
      return ((data << 10) | rem) ^ 0x5412;
    }

    function computeVersionBits(version) {
      let rem = version << 12;
      const poly = 0x1f25;
      for (let i = 17; i >= 12; i--) {
        if ((rem >>> i) & 1) {
          rem ^= poly << (i - 12);
        }
      }
      return (version << 12) | rem;
    }

    function applyMaskFormula(mask, r, c) {
      switch (mask) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return false;
      }
    }

    function buildBaseMatrix(version) {
      const size = 17 + 4 * version;
      // modules: 0 (light) or 1 (dark); isFunc: true if reserved function module
      const modules = Array.from({ length: size }, () => new Uint8Array(size));
      const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

      const setFunc = (r, c, dark) => {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        modules[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
      };

      const drawFinder = (top, left) => {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const r = top + dr;
            const c = left + dc;
            if (r < 0 || c < 0 || r >= size || c >= size) continue;
            const isOuterBorder = dr === -1 || dr === 7 || dc === -1 || dc === 7;
            const isRing =
              !isOuterBorder &&
              (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
                (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
            setFunc(r, c, isRing);
          }
        }
      };

      // 3 Finder patterns + separators
      drawFinder(0, 0);
      drawFinder(0, size - 7);
      drawFinder(size - 7, 0);

      // Timing patterns
      for (let i = 8; i < size - 8; i++) {
        const dark = i % 2 === 0;
        setFunc(6, i, dark);
        setFunc(i, 6, dark);
      }

      // Alignment patterns
      const centers = ALIGNMENT_CENTERS[version] || [];
      for (const cr of centers) {
        for (const cc of centers) {
          // Skip overlapping with 3 finder patterns
          if (
            (cr <= 8 && cc <= 8) ||
            (cr <= 8 && cc >= size - 9) ||
            (cr >= size - 9 && cc <= 8)
          ) {
            continue;
          }
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const dist = Math.max(Math.abs(dr), Math.abs(dc));
              setFunc(cr + dr, cc + dc, dist === 2 || dist === 0);
            }
          }
        }
      }

      // Dark module (4*V + 9, 8)
      setFunc(4 * version + 9, 8, true);

      // Reserve format info areas
      for (let i = 0; i <= 8; i++) {
        if (i !== 6) {
          isFunc[8][i] = 1;
          isFunc[i][8] = 1;
        }
      }
      for (let i = 0; i < 8; i++) {
        isFunc[8][size - 1 - i] = 1;
      }
      for (let i = 0; i < 7; i++) {
        isFunc[size - 1 - i][8] = 1;
      }

      // Version info (V >= 7)
      if (version >= 7) {
        const vBits = computeVersionBits(version);
        for (let i = 0; i < 18; i++) {
          const bit = (vBits >>> i) & 1;
          const a = Math.floor(i / 3);
          const b = (i % 3) + size - 11;
          setFunc(a, b, bit === 1);
          setFunc(b, a, bit === 1);
        }
      }

      return { size, modules, isFunc };
    }

    function writeFormatInfo(modules, size, ecFormatBits, maskPattern) {
      const bits = computeFormatBits(ecFormatBits, maskPattern);
      // Bit 14 (MSB) to Bit 0 (LSB)
      // Copy 1: around top-left finder
      const topLeftCoords = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
        [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
      ];
      // Copy 2: bottom-left vertical (bits 14..8) & top-right horizontal (bits 7..0)
      const secondCoords = [
        [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
        [size - 5, 8], [size - 6, 8], [size - 7, 8],
        [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5],
        [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1],
      ];
      for (let i = 0; i < 15; i++) {
        const bit = (bits >>> (14 - i)) & 1;
        const [r1, c1] = topLeftCoords[i];
        const [r2, c2] = secondCoords[i];
        modules[r1][c1] = bit;
        modules[r2][c2] = bit;
      }
    }

    function placeDataBits(modules, isFunc, size, finalBytes) {
      let bitIdx = 0;
      const totalBits = finalBytes.length * 8;
      let upward = true;

      for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
        if (rightCol === 6) rightCol = 5; // skip vertical timing column
        for (let step = 0; step < size; step++) {
          const r = upward ? size - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = rightCol - dx;
            if (!isFunc[r][c]) {
              let bit = 0;
              if (bitIdx < totalBits) {
                bit = (finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
                bitIdx++;
              }
              modules[r][c] = bit;
            }
          }
        }
        upward = !upward;
      }
    }

    function computePenalty(modules, size) {
      let penalty = 0;
      // Rule 1: 5+ consecutive same-color modules in row/col
      for (let r = 0; r < size; r++) {
        let runLen = 1;
        for (let c = 1; c < size; c++) {
          if (modules[r][c] === modules[r][c - 1]) {
            runLen++;
          } else {
            if (runLen >= 5) penalty += 3 + (runLen - 5);
            runLen = 1;
          }
        }
        if (runLen >= 5) penalty += 3 + (runLen - 5);
      }
      for (let c = 0; c < size; c++) {
        let runLen = 1;
        for (let r = 1; r < size; r++) {
          if (modules[r][c] === modules[r - 1][c]) {
            runLen++;
          } else {
            if (runLen >= 5) penalty += 3 + (runLen - 5);
            runLen = 1;
          }
        }
        if (runLen >= 5) penalty += 3 + (runLen - 5);
      }
      // Rule 2: 2x2 blocks of same color
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const v = modules[r][c];
          if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
            penalty += 3;
          }
        }
      }
      // Rule 3: Finder-like 1:1:3:1:1 patterns
      const patA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
      const patB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c <= size - 11; c++) {
          let mA = true, mB = true;
          for (let k = 0; k < 11; k++) {
            if (modules[r][c + k] !== patA[k]) mA = false;
            if (modules[r][c + k] !== patB[k]) mB = false;
            if (!mA && !mB) break;
          }
          if (mA || mB) penalty += 40;
        }
      }
      for (let c = 0; c < size; c++) {
        for (let r = 0; r <= size - 11; r++) {
          let mA = true, mB = true;
          for (let k = 0; k < 11; k++) {
            if (modules[r + k][c] !== patA[k]) mA = false;
            if (modules[r + k][c] !== patB[k]) mB = false;
            if (!mA && !mB) break;
          }
          if (mA || mB) penalty += 40;
        }
      }
      // Rule 4: Dark balance
      let darkCount = 0;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          darkCount += modules[r][c];
        }
      }
      const total = size * size;
      const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
      penalty += k * 10;
      return penalty;
    }

    function encode(text) {
      const bytes = encodeUtf8(text);
      const spec = selectSpec(bytes.length);
      const version = spec[0];
      const ecLevel = spec[1];
      const ecFormatBits = spec[2];

      const dataCW = buildDataCodewords(bytes, spec);
      const finalBytes = interleaveBlocks(dataCW, spec);
      const { size, modules: baseModules, isFunc } = buildBaseMatrix(version);
      placeDataBits(baseModules, isFunc, size, finalBytes);

      let bestMask = 0;
      let bestPenalty = Infinity;
      let bestModules = null;

      for (let mask = 0; mask < 8; mask++) {
        const candidate = baseModules.map((row) => new Uint8Array(row));
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (!isFunc[r][c] && applyMaskFormula(mask, r, c)) {
              candidate[r][c] ^= 1;
            }
          }
        }
        writeFormatInfo(candidate, size, ecFormatBits, mask);
        const score = computePenalty(candidate, size);
        if (score < bestPenalty) {
          bestPenalty = score;
          bestMask = mask;
          bestModules = candidate;
        }
      }

      return {
        version,
        ecLevel,
        mask: bestMask,
        size,
        modules: bestModules,
      };
    }

    function renderToCanvas(canvas, text, pixelSize = 200) {
      const qr = encode(text);
      const quiet = 4;
      const totalModules = qr.size + quiet * 2;
      const scale = Math.max(2, Math.floor(pixelSize / totalModules));
      const actualSize = totalModules * scale;

      canvas.width = actualSize;
      canvas.height = actualSize;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, actualSize, actualSize);
      ctx.fillStyle = '#111827';

      for (let r = 0; r < qr.size; r++) {
        for (let c = 0; c < qr.size; c++) {
          if (qr.modules[r][c]) {
            ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
          }
        }
      }
      return qr;
    }

    return { encode, renderToCanvas, computeFormatBits, computeVersionBits };
  })();
