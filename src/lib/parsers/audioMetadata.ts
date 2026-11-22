/**
 * Zero-dependency, zero-freeze audio metadata header reader.
 * Reads ONLY a small slice (128KB header + 128B ID3v1 tail) via Blob.slice()
 * so multi-hundred-MB MP3/M4B/M4A audiobooks never stall the main thread or blow up RAM.
 */

export interface AudioTagMetadata {
  title?: string;
  album?: string;
  artist?: string;
  trackNumber?: number;
  totalTracks?: number;
  discNumber?: number;
  year?: number;
  coverDataUrl?: string;
  durationSeconds?: number;
  mimeType: string;
}

const HEADER_PEEK_BYTES = 256 * 1024; // 256KB covers almost all ID3v2 headers + embedded covers & MP4 moov atoms
const MAX_COVER_BYTES = 180 * 1024;   // Cap embedded base64 cover to keep IndexedDB list snappy

export function inferAudioMimeType(fileName: string, browserType?: string): string {
  if (browserType && browserType.startsWith('audio/')) return browserType;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.m4b') || lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.ogg') || lower.endsWith('.oga')) return 'audio/ogg';
  if (lower.endsWith('.opus')) return 'audio/opus';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.flac')) return 'audio/flac';
  return 'audio/mpeg';
}

function uint8ToBase64Chunked(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function decodeId3Text(bytes: Uint8Array, encoding: number): string {
  try {
    if (encoding === 0) {
      // ISO-8859-1 / Latin-1
      let str = '';
      for (let i = 0; i < bytes.length; i++) {
        if (bytes[i] === 0) break;
        str += String.fromCharCode(bytes[i]);
      }
      return str.trim();
    }
    if (encoding === 1) {
      // UTF-16 with BOM
      if (bytes.length >= 2) {
        const isLE = bytes[0] === 0xff && bytes[1] === 0xfe;
        const isBE = bytes[0] === 0xfe && bytes[1] === 0xff;
        const decoder = new TextDecoder(isBE ? 'utf-16be' : 'utf-16le');
        return decoder.decode(isLE || isBE ? bytes.subarray(2) : bytes).replace(/\0/g, '').trim();
      }
    }
    if (encoding === 2) {
      // UTF-16BE without BOM
      return new TextDecoder('utf-16be').decode(bytes).replace(/\0/g, '').trim();
    }
    // encoding === 3 -> UTF-8
    return new TextDecoder('utf-8').decode(bytes).replace(/\0/g, '').trim();
  } catch {
    return '';
  }
}

function parseTrackSlash(raw: string): { num?: number; total?: number } {
  const match = raw.trim().match(/^(\d+)(?:\s*\/\s*(\d+))?/);
  if (!match) return {};
  return {
    num: parseInt(match[1], 10) || undefined,
    total: match[2] ? parseInt(match[2], 10) || undefined : undefined
  };
}

/**
 * Parse ID3v2.3 / ID3v2.4 frames from the start of an MP3 buffer.
 */
function parseId3v2(buffer: ArrayBuffer): Partial<AudioTagMetadata> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 10) return {};

  // Check "ID3" magic
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return {};

  const majorVersion = bytes[3];
  if (majorVersion < 3 || majorVersion > 4) return {};

  const flags = bytes[5];
  const tagSize =
    ((bytes[6] & 0x7f) << 21) |
    ((bytes[7] & 0x7f) << 14) |
    ((bytes[8] & 0x7f) << 7) |
    (bytes[9] & 0x7f);

  const end = Math.min(bytes.length, 10 + tagSize);
  let offset = 10;

  // Skip extended header if present
  if ((flags & 0x40) !== 0 && offset + 4 <= end) {
    const extSize = majorVersion === 4
      ? ((bytes[offset] & 0x7f) << 21) | ((bytes[offset + 1] & 0x7f) << 14) | ((bytes[offset + 2] & 0x7f) << 7) | (bytes[offset + 3] & 0x7f)
      : view.getUint32(offset);
    offset += Math.max(4, extSize);
  }

  const out: Partial<AudioTagMetadata> = {};

  while (offset + 10 <= end) {
    // Padding zeros signal end of frames
    if (bytes[offset] === 0) break;

    const frameId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );

    const frameSize =
      majorVersion === 4
        ? ((bytes[offset + 4] & 0x7f) << 21) |
          ((bytes[offset + 5] & 0x7f) << 14) |
          ((bytes[offset + 6] & 0x7f) << 7) |
          (bytes[offset + 7] & 0x7f)
        : view.getUint32(offset + 4);

    if (frameSize <= 0 || offset + 10 + frameSize > bytes.length) break;

    const frameStart = offset + 10;
    const frameData = bytes.subarray(frameStart, frameStart + frameSize);

    if (frameId === 'TIT2' && frameData.length > 1) {
      out.title = decodeId3Text(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'TALB' && frameData.length > 1) {
      out.album = decodeId3Text(frameData.subarray(1), frameData[0]);
    } else if ((frameId === 'TPE1' || frameId === 'TPE2') && frameData.length > 1) {
      if (!out.artist || frameId === 'TPE1') {
        out.artist = decodeId3Text(frameData.subarray(1), frameData[0]);
      }
    } else if (frameId === 'TRCK' && frameData.length > 1) {
      const parsed = parseTrackSlash(decodeId3Text(frameData.subarray(1), frameData[0]));
      out.trackNumber = parsed.num;
      out.totalTracks = parsed.total;
    } else if (frameId === 'TPOS' && frameData.length > 1) {
      const parsed = parseTrackSlash(decodeId3Text(frameData.subarray(1), frameData[0]));
      out.discNumber = parsed.num;
    } else if ((frameId === 'TYER' || frameId === 'TDRC') && frameData.length > 1) {
      const yearStr = decodeId3Text(frameData.subarray(1), frameData[0]);
      const y = parseInt(yearStr.slice(0, 4), 10);
      if (y > 1900 && y < 2100) out.year = y;
    } else if (frameId === 'APIC' && !out.coverDataUrl && frameData.length > 16) {
      const encoding = frameData[0];
      let p = 1;
      let mime = '';
      while (p < frameData.length && frameData[p] !== 0) {
        mime += String.fromCharCode(frameData[p++]);
      }
      p += 2; // null terminator + picture type byte
      // Skip description (terminated by 1 or 2 zero bytes depending on encoding)
      if (encoding === 1 || encoding === 2) {
        while (p + 1 < frameData.length && !(frameData[p] === 0 && frameData[p + 1] === 0)) {
          p += 2;
        }
        p += 2;
      } else {
        while (p < frameData.length && frameData[p] !== 0) {
          p++;
        }
        p += 1;
      }
      if (p < frameData.length) {
        const imgBytes = frameData.subarray(p);
        if (imgBytes.length > 100 && imgBytes.length <= MAX_COVER_BYTES) {
          const validMime = mime.startsWith('image/') ? mime : 'image/jpeg';
          out.coverDataUrl = `data:${validMime};base64,${uint8ToBase64Chunked(imgBytes)}`;
        }
      }
    }

    offset += 10 + frameSize;
  }

  return out;
}

/**
 * Parse trailing 128-byte ID3v1 tag from an MP3 file tail.
 */
function parseId3v1(buffer: ArrayBuffer): Partial<AudioTagMetadata> {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 128) return {};
  const start = bytes.length - 128;
  if (bytes[start] !== 0x54 || bytes[start + 1] !== 0x41 || bytes[start + 2] !== 0x47) {
    return {}; // No "TAG" magic
  }

  const readStr = (from: number, len: number) =>
    decodeId3Text(bytes.subarray(start + from, start + from + len), 0);

  const out: Partial<AudioTagMetadata> = {};
  const title = readStr(3, 30);
  const artist = readStr(33, 30);
  const album = readStr(63, 30);
  const yearStr = readStr(93, 4);

  if (title) out.title = title;
  if (artist) out.artist = artist;
  if (album) out.album = album;
  const y = parseInt(yearStr, 10);
  if (y > 1900 && y < 2100) out.year = y;

  // ID3v1.1 track number at byte 126 when byte 125 === 0
  if (bytes[start + 125] === 0 && bytes[start + 126] > 0) {
    out.trackNumber = bytes[start + 126];
  }
  return out;
}

/**
 * Lightweight MP4 / M4B / M4A metadata atom scanner (ilst atoms inside header/tail slice).
 */
function parseMp4Atoms(buffer: ArrayBuffer): Partial<AudioTagMetadata> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const out: Partial<AudioTagMetadata> = {};

  // Locate 'ilst' atom marker in slice
  let ilstPos = -1;
  for (let i = 4; i < bytes.length - 8; i++) {
    if (bytes[i] === 0x69 && bytes[i + 1] === 0x6c && bytes[i + 2] === 0x73 && bytes[i + 3] === 0x74) {
      ilstPos = i - 4;
      break;
    }
  }
  if (ilstPos < 0) return out;

  const ilstSize = view.getUint32(ilstPos);
  const ilstEnd = Math.min(bytes.length, ilstPos + ilstSize);
  let pos = ilstPos + 8;

  while (pos + 8 <= ilstEnd) {
    const atomSize = view.getUint32(pos);
    if (atomSize < 16 || pos + atomSize > bytes.length) break;

    const b0 = bytes[pos + 4];
    const atomName = String.fromCharCode(b0, bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);

    // Inside each ilst item is a 'data' sub-atom at pos + 8
    const dataPos = pos + 8;
    if (dataPos + 16 <= pos + atomSize &&
      bytes[dataPos + 4] === 0x64 &&
      bytes[dataPos + 5] === 0x61 &&
      bytes[dataPos + 6] === 0x74 &&
      bytes[dataPos + 7] === 0x61) {
      const dataSize = view.getUint32(dataPos);
      const payloadStart = dataPos + 16;
      const payloadEnd = Math.min(pos + atomSize, dataPos + dataSize);
      const payload = bytes.subarray(payloadStart, payloadEnd);

      if (atomName === '\xa9nam') {
        out.title = new TextDecoder('utf-8').decode(payload).trim();
      } else if (atomName === '\xa9alb') {
        out.album = new TextDecoder('utf-8').decode(payload).trim();
      } else if (atomName === '\xa9ART' || atomName === 'aART') {
        if (!out.artist || atomName === '\xa9ART') {
          out.artist = new TextDecoder('utf-8').decode(payload).trim();
        }
      } else if (atomName === 'trkn' && payload.length >= 4) {
        const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const trk = dv.getUint16(2);
        if (trk > 0) out.trackNumber = trk;
        if (payload.length >= 6) {
          const total = dv.getUint16(4);
          if (total > 0) out.totalTracks = total;
        }
      } else if (atomName === 'disk' && payload.length >= 4) {
        const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
        const dsk = dv.getUint16(2);
        if (dsk > 0) out.discNumber = dsk;
      } else if (atomName === '\xa9day') {
        const y = parseInt(new TextDecoder('utf-8').decode(payload).slice(0, 4), 10);
        if (y > 1900 && y < 2100) out.year = y;
      }
    }

    pos += atomSize;
  }

  return out;
}

/**
 * Probes exact audio duration via an off-DOM Audio element using preload="metadata".
 * Never loads full audio bytes into JS memory and always revokes its Object URL.
 */
export function probeAudioDuration(blob: Blob, timeoutMs = 3000): Promise<number | undefined> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'metadata';

    let settled = false;
    const cleanup = (val?: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = '';
      URL.revokeObjectURL(url);
      resolve(val);
    };

    const timer = setTimeout(() => cleanup(undefined), timeoutMs);

    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration) : undefined;
      cleanup(dur);
    };
    audio.onerror = () => cleanup(undefined);
    audio.src = url;
  });
}

/**
 * Fast, non-blocking audio metadata peek (ID3v2 / ID3v1 / MP4-M4B atoms + duration).
 */
export async function peekAudioMetadata(file: File | Blob, fileName: string): Promise<AudioTagMetadata> {
  const mimeType = inferAudioMimeType(fileName, file.type);
  const lower = fileName.toLowerCase();
  let parsed: Partial<AudioTagMetadata> = {};

  try {
    const headSlice = file.slice(0, Math.min(file.size, HEADER_PEEK_BYTES));
    const headBuffer = await headSlice.arrayBuffer();

    if (lower.endsWith('.m4b') || lower.endsWith('.m4a') || lower.endsWith('.mp4')) {
      parsed = parseMp4Atoms(headBuffer);
      // M4B files sometimes place moov atom at the end of the file
      if (!parsed.album && !parsed.title && file.size > HEADER_PEEK_BYTES) {
        const tailSlice = file.slice(Math.max(0, file.size - HEADER_PEEK_BYTES), file.size);
        const tailBuffer = await tailSlice.arrayBuffer();
        parsed = parseMp4Atoms(tailBuffer);
      }
    } else {
      parsed = parseId3v2(headBuffer);
      if ((!parsed.album || !parsed.title) && file.size > 128) {
        const tailSlice = file.slice(file.size - 128, file.size);
        const tailBuffer = await tailSlice.arrayBuffer();
        const v1 = parseId3v1(tailBuffer);
        parsed = { ...v1, ...parsed };
      }
    }
  } catch (err) {
    console.warn('Audio tag peek skipped for', fileName, err);
  }

  const durationSeconds = await probeAudioDuration(file, 2500);

  return {
    ...parsed,
    durationSeconds,
    mimeType
  };
}
