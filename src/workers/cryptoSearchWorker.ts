// Web Worker for Client-Side Crypto (Metadata + Binary Book Chunks) & Full-Text Search
// Runs off the main thread with Transferable ArrayBuffers so large book syncs never freeze the UI

export interface SearchIndexItem {
  id: string;
  category: 'Books' | 'Notes' | 'Highlights' | 'Transcripts' | 'Flashcards';
  title: string;
  content: string;
  sourceRef?: string;
}

export interface SearchHit {
  id: string;
  category: 'Books' | 'Notes' | 'Highlights' | 'Transcripts' | 'Flashcards';
  title: string;
  snippet: string;
  sourceRef?: string;
  score: number;
}

let searchStore: SearchIndexItem[] = [];
const workerKeyCache = new Map<string, CryptoKey>();

function uint8ToBase64Chunked(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.byteLength));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const PBKDF2_ITERATIONS_V1 = 100_000;
const PBKDF2_ITERATIONS_V2 = 600_000;

async function computeWorkerCacheKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<string> {
  const enc = new TextEncoder();
  const prefixBytes = enc.encode(`${iterations}:${passphrase.length}:${passphrase}:`);
  const combined = new Uint8Array(prefixBytes.length + salt.length);
  combined.set(prefixBytes, 0);
  combined.set(salt, prefixBytes.length);
  const digest = await self.crypto.subtle.digest('SHA-256', combined);
  return uint8ToBase64Chunked(new Uint8Array(digest));
}

async function deriveKeyCached(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS_V1
): Promise<CryptoKey> {
  const cacheKey = await computeWorkerCacheKey(passphrase, salt, iterations);
  const cached = workerKeyCache.get(cacheKey);
  if (cached) return cached;

  const enc = new TextEncoder();
  const keyMaterial = await self.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const key = await self.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  if (workerKeyCache.size > 64) {
    const oldest = workerKeyCache.keys().next().value;
    if (oldest) workerKeyCache.delete(oldest);
  }
  workerKeyCache.set(cacheKey, key);
  return key;
}

self.onmessage = async (e: MessageEvent) => {
  const {
    type,
    id,
    payload,
    passphrase,
    encrypted,
    items,
    query,
    limit,
    chunkBuffer,
    saltBytes,
    ivBytes,
    aadString,
    chunkVersion
  } = e.data;

  try {
    switch (type) {
      case 'ENCRYPT': {
        const salt = self.crypto.getRandomValues(new Uint8Array(16));
        const iv = self.crypto.getRandomValues(new Uint8Array(12));
        const key = await deriveKeyCached(passphrase, salt, PBKDF2_ITERATIONS_V2);

        const encodedData = new TextEncoder().encode(payload);
        const cipherBuffer = await self.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv: iv as BufferSource },
          key,
          encodedData
        );

        const ciphertextB64 = uint8ToBase64Chunked(new Uint8Array(cipherBuffer));
        const ivB64 = uint8ToBase64Chunked(iv);
        const saltB64 = uint8ToBase64Chunked(salt);

        self.postMessage({
          type: 'ENCRYPT_SUCCESS',
          id,
          result: { ciphertext: ciphertextB64, iv: ivB64, salt: saltB64, version: 2 }
        });
        break;
      }

      case 'DECRYPT': {
        const salt = base64ToUint8(encrypted.salt);
        const iv = base64ToUint8(encrypted.iv);
        const cipher = base64ToUint8(encrypted.ciphertext);
        const iterations = (Number(encrypted.version) || 1) >= 2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;

        const key = await deriveKeyCached(passphrase, salt, iterations);
        const decryptedBuffer = await self.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: iv as BufferSource },
          key,
          cipher as BufferSource
        );

        const decryptedString = new TextDecoder().decode(decryptedBuffer);
        self.postMessage({
          type: 'DECRYPT_SUCCESS',
          id,
          result: decryptedString
        });
        break;
      }

      case 'ENCRYPT_CHUNK': {
        const salt = new Uint8Array(saltBytes);
        // Always generate a fresh 12-byte IV per chunk (never reuse iv + key)
        const iv = self.crypto.getRandomValues(new Uint8Array(12));
        const ver = typeof chunkVersion === 'number' ? chunkVersion : 2;
        const iterations = ver >= 2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;
        const key = await deriveKeyCached(passphrase, salt, iterations);
        const additionalData = new TextEncoder().encode(aadString || '');

        const cipherBuffer = await self.crypto.subtle.encrypt(
          {
            name: 'AES-GCM',
            iv: iv as BufferSource,
            additionalData: additionalData as BufferSource
          },
          key,
          chunkBuffer
        );

        (self as unknown as Worker).postMessage(
          {
            type: 'ENCRYPT_CHUNK_SUCCESS',
            id,
            ciphertextBuffer: cipherBuffer,
            ivBuffer: iv.buffer,
            saltBuffer: salt.buffer,
            chunkVersion: ver
          },
          [cipherBuffer, iv.buffer, salt.buffer]
        );
        break;
      }

      case 'DECRYPT_CHUNK': {
        const salt = new Uint8Array(saltBytes);
        const iv = new Uint8Array(ivBytes);
        const ver = typeof chunkVersion === 'number' ? chunkVersion : 1;
        const iterations = ver >= 2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;
        const key = await deriveKeyCached(passphrase, salt, iterations);
        const additionalData = new TextEncoder().encode(aadString || '');

        const plainBuffer = await self.crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: iv as BufferSource,
            additionalData: additionalData as BufferSource
          },
          key,
          chunkBuffer
        );

        (self as unknown as Worker).postMessage(
          {
            type: 'DECRYPT_CHUNK_SUCCESS',
            id,
            plainBuffer
          },
          [plainBuffer]
        );
        break;
      }

      case 'BUILD_INDEX': {
        searchStore = items || [];
        self.postMessage({
          type: 'BUILD_INDEX_SUCCESS',
          id,
          count: searchStore.length
        });
        break;
      }

      case 'SEARCH': {
        if (!query || query.trim().length === 0) {
          self.postMessage({ type: 'SEARCH_SUCCESS', id, results: [] });
          return;
        }

        const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const maxResults = limit || 15;
        const hits: SearchHit[] = [];

        for (const item of searchStore) {
          const titleLower = item.title.toLowerCase();
          const contentLower = item.content.toLowerCase();

          let matchScore = 0;
          let matchedTermIndex = -1;

          for (const term of terms) {
            if (titleLower.includes(term)) {
              matchScore += 10;
              if (matchedTermIndex === -1) matchedTermIndex = contentLower.indexOf(term);
            }
            if (contentLower.includes(term)) {
              matchScore += 3;
              if (matchedTermIndex === -1) matchedTermIndex = contentLower.indexOf(term);
            }
          }

          if (matchScore > 0) {
            let snippet = '';
            if (matchedTermIndex >= 0) {
              const start = Math.max(0, matchedTermIndex - 40);
              const end = Math.min(item.content.length, matchedTermIndex + 90);
              const rawSlice = item.content.substring(start, end);
              snippet = (start > 0 ? '...' : '') + rawSlice + (end < item.content.length ? '...' : '');
            } else {
              snippet = item.content.substring(0, 110) + (item.content.length > 110 ? '...' : '');
            }

            hits.push({
              id: item.id,
              category: item.category,
              title: item.title,
              snippet,
              sourceRef: item.sourceRef,
              score: matchScore
            });
          }
        }

        hits.sort((a, b) => b.score - a.score);
        const results = hits.slice(0, maxResults);

        self.postMessage({
          type: 'SEARCH_SUCCESS',
          id,
          results
        });
        break;
      }

      default:
        self.postMessage({ type: 'ERROR', id, error: `Unknown worker action: ${type}` });
    }
  } catch (err: any) {
    self.postMessage({
      type: 'ERROR',
      id,
      error: err?.message || 'Worker processing error'
    });
  }
};
