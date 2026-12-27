  // ============================================================================
  // 3.6 纯 JS ISO-BMFF (fMP4) 音视频本地无损合并引擎
  //     直接将 B 站 DASH 视频 .m4s + 音频 .m4s 在浏览器内无损封装为单文件 .mp4
  // ============================================================================
  const Fmp4Muxer = (function buildFmp4Muxer() {
    function readU32(u8, off) {
      return (
        ((u8[off] << 24) | (u8[off + 1] << 16) | (u8[off + 2] << 8) | u8[off + 3]) >>> 0
      );
    }

    function writeU32(u8, off, val) {
      u8[off] = (val >>> 24) & 0xff;
      u8[off + 1] = (val >>> 16) & 0xff;
      u8[off + 2] = (val >>> 8) & 0xff;
      u8[off + 3] = val & 0xff;
    }

    function readU64AsNumber(u8, off) {
      const hi = readU32(u8, off);
      const lo = readU32(u8, off + 4);
      return hi * 4294967296 + lo;
    }

    function writeU64FromNumber(u8, off, val) {
      const hi = Math.floor(val / 4294967296) >>> 0;
      const lo = (val >>> 0);
      writeU32(u8, off, hi);
      writeU32(u8, off + 4, lo);
    }

    function readType(u8, off) {
      return String.fromCharCode(u8[off], u8[off + 1], u8[off + 2], u8[off + 3]);
    }

    function parseBoxes(u8, start = 0, end = u8.length) {
      const boxes = [];
      let pos = start;
      while (pos + 8 <= end) {
        let size = readU32(u8, pos);
        const type = readType(u8, pos + 4);
        let headerLen = 8;
        if (size === 1) {
          if (pos + 16 > end) break;
          size = readU64AsNumber(u8, pos + 8);
          headerLen = 16;
        } else if (size === 0) {
          size = end - pos;
        }
        if (size < headerLen || pos + size > end) break;
        boxes.push({
          type,
          start: pos,
          end: pos + size,
          headerLen,
          size,
          dataStart: pos + headerLen,
        });
        pos += size;
      }
      return boxes;
    }

    function concatBytes(chunks) {
      let total = 0;
      for (const c of chunks) total += c.length;
      const out = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        out.set(c, offset);
        offset += c.length;
      }
      return out;
    }

    function wrapBox(type, payloadChunks) {
      let payloadLen = 0;
      for (const c of payloadChunks) payloadLen += c.length;
      const total = 8 + payloadLen;
      const out = new Uint8Array(total);
      writeU32(out, 0, total);
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      let off = 8;
      for (const c of payloadChunks) {
        out.set(c, off);
        off += c.length;
      }
      return out;
    }

    function buildFtyp() {
      const brands = ['isom', 'iso5', 'iso6', 'mp41', 'dash'];
      const payload = new Uint8Array(8 + brands.length * 4);
      // major_brand = 'isom', minor_version = 512
      for (let i = 0; i < 4; i++) payload[i] = 'isom'.charCodeAt(i);
      writeU32(payload, 4, 512);
      let off = 8;
      for (const b of brands) {
        for (let i = 0; i < 4; i++) payload[off + i] = b.charCodeAt(i);
        off += 4;
      }
      return wrapBox('ftyp', [payload]);
    }

    function patchTkhdTrackId(trakBytes, newTrackId) {
      const copy = new Uint8Array(trakBytes);
      const children = parseBoxes(copy, 8, copy.length);
      const tkhd = children.find((b) => b.type === 'tkhd');
      if (tkhd) {
        const ver = copy[tkhd.dataStart];
        const trackIdOff = tkhd.dataStart + (ver === 1 ? 20 : 12);
        if (trackIdOff + 4 <= tkhd.end) {
          writeU32(copy, trackIdOff, newTrackId);
        }
      }
      return copy;
    }

    function getMdhdTimescale(trakBytes) {
      const children = parseBoxes(trakBytes, 8, trakBytes.length);
      const mdia = children.find((b) => b.type === 'mdia');
      if (!mdia) return 1000;
      const mdiaChildren = parseBoxes(trakBytes, mdia.dataStart, mdia.end);
      const mdhd = mdiaChildren.find((b) => b.type === 'mdhd');
      if (!mdhd) return 1000;
      const ver = trakBytes[mdhd.dataStart];
      const tsOff = mdhd.dataStart + (ver === 1 ? 20 : 12);
      return readU32(trakBytes, tsOff) || 1000;
    }

    function extractPatchedTrex(mvexBytes, newTrackId) {
      if (!mvexBytes) {
        // 构造默认 trex (version=0, flags=0, trackId, sampleDescIdx=1, dur=0, size=0, flags=0)
        const p = new Uint8Array(24);
        writeU32(p, 4, newTrackId);
        writeU32(p, 8, 1);
        return wrapBox('trex', [p]);
      }
      const children = parseBoxes(mvexBytes, 8, mvexBytes.length);
      const trex = children.find((b) => b.type === 'trex');
      if (!trex) {
        const p = new Uint8Array(24);
        writeU32(p, 4, newTrackId);
        writeU32(p, 8, 1);
        return wrapBox('trex', [p]);
      }
      const copy = mvexBytes.slice(trex.start, trex.end);
      writeU32(copy, 8 + 4, newTrackId);
      return copy;
    }

    function buildMergedMvhd(vMvhdBytes, aMvhdBytes) {
      const copy = new Uint8Array(vMvhdBytes);
      const vVer = copy[8];
      const vTsOff = 8 + (vVer === 1 ? 20 : 12);
      const vDurOff = vTsOff + 4;
      const vTs = readU32(copy, vTsOff) || 1000;
      const vDur = vVer === 1 ? readU64AsNumber(copy, vDurOff) : readU32(copy, vDurOff);

      let maxDur = vDur;
      if (aMvhdBytes && aMvhdBytes.length >= 32) {
        const aVer = aMvhdBytes[8];
        const aTsOff = 8 + (aVer === 1 ? 20 : 12);
        const aDurOff = aTsOff + 4;
        const aTs = readU32(aMvhdBytes, aTsOff) || 1000;
        const aDur = aVer === 1 ? readU64AsNumber(aMvhdBytes, aDurOff) : readU32(aMvhdBytes, aDurOff);
        const aDurInV = Math.round((aDur / aTs) * vTs);
        if (aDurInV > maxDur) maxDur = aDurInV;
      }

      if (vVer === 1) {
        writeU64FromNumber(copy, vDurOff, maxDur);
      } else {
        writeU32(copy, vDurOff, Math.min(0xffffffff, maxDur));
      }
      // mvhd 最后 4 字节为 next_track_ID -> 设为 3 (1=video, 2=audio)
      writeU32(copy, copy.length - 4, 3);
      return copy;
    }

    function parseStreamParts(rawBuf) {
      const u8 = rawBuf instanceof Uint8Array ? rawBuf : new Uint8Array(rawBuf);
      const topBoxes = parseBoxes(u8, 0, u8.length);
      const moovBox = topBoxes.find((b) => b.type === 'moov');
      if (!moovBox) {
        throw new Error('媒体流缺少 moov 头部，无法本地封装');
      }
      const moovChildren = parseBoxes(u8, moovBox.dataStart, moovBox.end);
      const mvhdBox = moovChildren.find((b) => b.type === 'mvhd');
      const trakBox = moovChildren.find((b) => b.type === 'trak');
      const mvexBox = moovChildren.find((b) => b.type === 'mvex');
      if (!mvhdBox || !trakBox) {
        throw new Error('媒体流 moov 结构不完整');
      }

      const mvhdBytes = u8.slice(mvhdBox.start, mvhdBox.end);
      const trakBytes = u8.slice(trakBox.start, trakBox.end);
      const mvexBytes = mvexBox ? u8.slice(mvexBox.start, mvexBox.end) : null;
      const timescale = getMdhdTimescale(trakBytes);

      const fragments = [];
      for (let i = 0; i < topBoxes.length; i++) {
        if (topBoxes[i].type === 'moof' && i + 1 < topBoxes.length && topBoxes[i + 1].type === 'mdat') {
          const moofBox = topBoxes[i];
          const mdatBox = topBoxes[i + 1];
          // mdat 只读不改，使用 subarray 零拷贝视图，大幅降低大视频合并峰值内存。
          fragments.push({
            moof: u8.slice(moofBox.start, moofBox.end),
            mdat: u8.subarray(mdatBox.start, mdatBox.end),
          });
          i++;
        }
      }
      if (fragments.length === 0) {
        throw new Error('媒体流不是分段 fMP4 格式（缺少 moof/mdat）');
      }
      return { mvhdBytes, trakBytes, mvexBytes, timescale, fragments };
    }

    function inspectAndPatchMoof(moofBytes, newTrackId, timescale, fallbackOrder) {
      const copy = new Uint8Array(moofBytes);
      const children = parseBoxes(copy, 8, copy.length);
      let mfhdSeqOff = -1;
      let baseDataOffsetPos = -1;
      let timeSec = fallbackOrder * 0.001;

      const mfhd = children.find((b) => b.type === 'mfhd');
      if (mfhd && mfhd.dataStart + 8 <= mfhd.end) {
        mfhdSeqOff = mfhd.dataStart + 4;
      }

      const traf = children.find((b) => b.type === 'traf');
      if (traf) {
        const trafChildren = parseBoxes(copy, traf.dataStart, traf.end);
        const tfhd = trafChildren.find((b) => b.type === 'tfhd');
        if (tfhd && tfhd.dataStart + 8 <= tfhd.end) {
          const flags =
            ((copy[tfhd.dataStart + 1] << 16) |
              (copy[tfhd.dataStart + 2] << 8) |
              copy[tfhd.dataStart + 3]) >>>
            0;
          writeU32(copy, tfhd.dataStart + 4, newTrackId);
          // 若存在 base-data-offset-present (0x000001)，记录其 64-bit 偏移以便最终定位回填
          if ((flags & 0x000001) !== 0 && tfhd.dataStart + 16 <= tfhd.end) {
            baseDataOffsetPos = tfhd.dataStart + 8;
          }
        }

        const tfdt = trafChildren.find((b) => b.type === 'tfdt');
        if (tfdt && tfdt.dataStart + 8 <= tfdt.end) {
          const ver = copy[tfdt.dataStart];
          const decodeTime =
            ver === 1 && tfdt.dataStart + 12 <= tfdt.end
              ? readU64AsNumber(copy, tfdt.dataStart + 4)
              : readU32(copy, tfdt.dataStart + 4);
          timeSec = decodeTime / (timescale || 1000);
        }
      }

      return { moof: copy, mfhdSeqOff, baseDataOffsetPos, timeSec };
    }

    function checkAbort(signal) {
      if (signal?.aborted) throw new Error('__ABORTED__');
    }

    function buildHeaderAndFrags(videoBuf, audioBuf) {
      const v = parseStreamParts(videoBuf);
      const a = parseStreamParts(audioBuf);

      const ftyp = buildFtyp();
      const mergedMvhd = buildMergedMvhd(v.mvhdBytes, a.mvhdBytes);
      const vTrak = patchTkhdTrackId(v.trakBytes, 1);
      const aTrak = patchTkhdTrackId(a.trakBytes, 2);
      const vTrex = extractPatchedTrex(v.mvexBytes, 1);
      const aTrex = extractPatchedTrex(a.mvexBytes, 2);
      const mergedMvex = wrapBox('mvex', [vTrex, aTrex]);
      const mergedMoov = wrapBox('moov', [mergedMvhd, vTrak, aTrak, mergedMvex]);
      return { v, a, ftyp, mergedMoov };
    }

    function muxToChunks(videoBuf, audioBuf, signal = null) {
      checkAbort(signal);
      const { v, a, ftyp, mergedMoov } = buildHeaderAndFrags(videoBuf, audioBuf);
      checkAbort(signal);

      const allFrags = [];
      v.fragments.forEach((f, idx) => {
        const patched = inspectAndPatchMoof(f.moof, 1, v.timescale, idx);
        allFrags.push({ ...patched, mdat: f.mdat, trackOrder: 0, origIdx: idx });
      });
      a.fragments.forEach((f, idx) => {
        const patched = inspectAndPatchMoof(f.moof, 2, a.timescale, idx);
        allFrags.push({ ...patched, mdat: f.mdat, trackOrder: 1, origIdx: idx });
      });

      // 按解码时间戳交织排列视频与音频分片，确保播放器流畅寻址与零卡顿
      allFrags.sort((x, y) => {
        if (Math.abs(x.timeSec - y.timeSec) > 0.0001) return x.timeSec - y.timeSec;
        if (x.trackOrder !== y.trackOrder) return x.trackOrder - y.trackOrder;
        return x.origIdx - y.origIdx;
      });

      const chunks = [ftyp, mergedMoov];
      let cursor = ftyp.length + mergedMoov.length;
      let seq = 1;
      for (const frag of allFrags) {
        if ((seq & 63) === 0) checkAbort(signal);
        if (frag.mfhdSeqOff >= 0) {
          writeU32(frag.moof, frag.mfhdSeqOff, seq++);
        }
        if (frag.baseDataOffsetPos >= 0) {
          writeU64FromNumber(frag.moof, frag.baseDataOffsetPos, cursor);
        }
        chunks.push(frag.moof, frag.mdat);
        cursor += frag.moof.length + frag.mdat.length;
      }

      return { chunks, totalBytes: cursor };
    }

    async function muxAsync(videoBuf, audioBuf, { signal = null, onProgress = null } = {}) {
      const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0));
      checkAbort(signal);
      const { v, a, ftyp, mergedMoov } = buildHeaderAndFrags(videoBuf, audioBuf);
      await yieldFrame();
      checkAbort(signal);

      const totalCount = v.fragments.length + a.fragments.length;
      const allFrags = [];
      let done = 0;

      for (let idx = 0; idx < v.fragments.length; idx++) {
        if ((idx & 63) === 0) {
          checkAbort(signal);
          if (idx > 0) await yieldFrame();
        }
        const f = v.fragments[idx];
        allFrags.push({ ...inspectAndPatchMoof(f.moof, 1, v.timescale, idx), mdat: f.mdat, trackOrder: 0, origIdx: idx });
        done++;
        if (onProgress && (done & 63) === 0) onProgress(Math.round((done / totalCount) * 60));
      }
      for (let idx = 0; idx < a.fragments.length; idx++) {
        if ((idx & 63) === 0) {
          checkAbort(signal);
          if (idx > 0) await yieldFrame();
        }
        const f = a.fragments[idx];
        allFrags.push({ ...inspectAndPatchMoof(f.moof, 2, a.timescale, idx), mdat: f.mdat, trackOrder: 1, origIdx: idx });
        done++;
        if (onProgress && (done & 63) === 0) onProgress(Math.round((done / totalCount) * 60));
      }

      checkAbort(signal);
      allFrags.sort((x, y) => {
        if (Math.abs(x.timeSec - y.timeSec) > 0.0001) return x.timeSec - y.timeSec;
        if (x.trackOrder !== y.trackOrder) return x.trackOrder - y.trackOrder;
        return x.origIdx - y.origIdx;
      });

      const chunks = [ftyp, mergedMoov];
      let cursor = ftyp.length + mergedMoov.length;
      let seq = 1;
      for (let i = 0; i < allFrags.length; i++) {
        if ((i & 127) === 0) {
          checkAbort(signal);
          if (i > 0) {
            onProgress?.(60 + Math.round((i / allFrags.length) * 40));
            await yieldFrame();
          }
        }
        const frag = allFrags[i];
        if (frag.mfhdSeqOff >= 0) writeU32(frag.moof, frag.mfhdSeqOff, seq++);
        if (frag.baseDataOffsetPos >= 0) writeU64FromNumber(frag.moof, frag.baseDataOffsetPos, cursor);
        chunks.push(frag.moof, frag.mdat);
        cursor += frag.moof.length + frag.mdat.length;
      }

      checkAbort(signal);
      onProgress?.(100);
      return { chunks, totalBytes: cursor };
    }

    function mux(videoBuf, audioBuf) {
      const { chunks } = muxToChunks(videoBuf, audioBuf);
      return concatBytes(chunks);
    }

    function toOwnedArrayBuffer(input) {
      if (input instanceof ArrayBuffer) return input;
      if (ArrayBuffer.isView(input)) {
        if (input.byteOffset === 0 && input.byteLength === input.buffer.byteLength) {
          return input.buffer;
        }
        return input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
      }
      throw new Error('无效的音视频缓冲区');
    }

    async function muxInWorker(videoBuf, audioBuf, { signal = null, onProgress = null } = {}) {
      checkAbort(signal);
      const WorkerCtor = globalThis.Worker;
      const BlobCtor = globalThis.Blob;
      const UrlApi = globalThis.URL;
      if (typeof WorkerCtor !== 'function' || typeof BlobCtor !== 'function' || typeof UrlApi?.createObjectURL !== 'function') {
        const res = await muxAsync(videoBuf, audioBuf, { signal, onProgress });
        return { ...res, usedWorker: false };
      }

      const workerCode = `
        const Fmp4Muxer = (${buildFmp4Muxer.toString()})();
        self.onmessage = async (ev) => {
          const msg = ev.data;
          if (!msg || msg.type !== 'mux') return;
          try {
            const vBuf = msg.videoBuf;
            const aBuf = msg.audioBuf;
            const { chunks, totalBytes } = await Fmp4Muxer.muxAsync(vBuf, aBuf, {
              onProgress: (p) => self.postMessage({ type: 'progress', percent: p }),
            });
            const rawBuffers = new Set();
            const descriptors = chunks.map((c) => {
              if (c.buffer === vBuf) return { k: 'v', o: c.byteOffset, l: c.byteLength };
              if (c.buffer === aBuf) return { k: 'a', o: c.byteOffset, l: c.byteLength };
              const copy = (c.byteOffset === 0 && c.byteLength === c.buffer.byteLength)
                ? c
                : c.slice();
              rawBuffers.add(copy.buffer);
              return { k: 'r', d: copy };
            });
            self.postMessage(
              { type: 'done', videoBuf: vBuf, audioBuf: aBuf, descriptors, totalBytes },
              [vBuf, aBuf, ...rawBuffers]
            );
          } catch (err) {
            self.postMessage({ type: 'error', message: err?.message || String(err) });
          }
        };
        self.postMessage({ type: 'ready' });
      `;

      let blobUrl = '';
      let worker = null;
      const cleanup = () => {
        if (worker) {
          try { worker.terminate(); } catch {}
          worker = null;
        }
        if (blobUrl) {
          try { UrlApi.revokeObjectURL(blobUrl); } catch {}
          blobUrl = '';
        }
      };

      try {
        blobUrl = UrlApi.createObjectURL(new BlobCtor([workerCode], { type: 'application/javascript' }));
        worker = new WorkerCtor(blobUrl);
      } catch {
        cleanup();
        const res = await muxAsync(videoBuf, audioBuf, { signal, onProgress });
        return { ...res, usedWorker: false };
      }

      // CSP 安全握手：在 transfer 转移缓冲区前先确认 Worker 能正常启动
      const ready = await new Promise((resolve) => {
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          worker?.removeEventListener?.('message', onReadyMsg);
          worker?.removeEventListener?.('error', onReadyErr);
          signal?.removeEventListener?.('abort', onEarlyAbort);
          resolve(ok);
        };
        const onReadyMsg = (ev) => {
          if (ev.data?.type === 'ready') finish(true);
        };
        const onReadyErr = () => finish(false);
        const onEarlyAbort = () => finish('aborted');
        const timer = setTimeout(() => finish(false), 800);
        worker.addEventListener('message', onReadyMsg);
        worker.addEventListener('error', onReadyErr);
        signal?.addEventListener?.('abort', onEarlyAbort, { once: true });
      });

      if (ready === 'aborted' || signal?.aborted) {
        cleanup();
        throw new Error('__ABORTED__');
      }
      if (!ready) {
        cleanup();
        const res = await muxAsync(videoBuf, audioBuf, { signal, onProgress });
        return { ...res, usedWorker: false };
      }

      return new Promise((resolve, reject) => {
        let settled = false;
        const onAbort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('__ABORTED__'));
        };
        signal?.addEventListener?.('abort', onAbort, { once: true });

        worker.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || settled) return;
          if (msg.type === 'progress') {
            onProgress?.(msg.percent);
            return;
          }
          if (msg.type === 'done') {
            settled = true;
            signal?.removeEventListener?.('abort', onAbort);
            const chunks = msg.descriptors.map((desc) => {
              if (desc.k === 'v') return new Uint8Array(msg.videoBuf, desc.o, desc.l);
              if (desc.k === 'a') return new Uint8Array(msg.audioBuf, desc.o, desc.l);
              return desc.d;
            });
            cleanup();
            onProgress?.(100);
            resolve({ chunks, totalBytes: msg.totalBytes, usedWorker: true });
            return;
          }
          if (msg.type === 'error') {
            settled = true;
            signal?.removeEventListener?.('abort', onAbort);
            cleanup();
            reject(new Error(msg.message || '后台合并失败'));
          }
        };

        worker.onerror = (err) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener?.('abort', onAbort);
          cleanup();
          reject(new Error(err?.message || 'Worker 运行异常'));
        };

        const vTransfer = toOwnedArrayBuffer(videoBuf);
        const aTransfer = toOwnedArrayBuffer(audioBuf);
        worker.postMessage({ type: 'mux', videoBuf: vTransfer, audioBuf: aTransfer }, [vTransfer, aTransfer]);
      });
    }

    return { mux, muxToChunks, muxAsync, muxInWorker, parseBoxes };
  })();
