import {
  EncryptedPayload,
  EncryptedBinaryChunk,
  encryptData,
  decryptData,
  encryptBinaryChunk,
  decryptBinaryChunk
} from '@/lib/crypto/vaultCrypto';
import { SearchIndexItem, SearchHit } from '@/workers/cryptoSearchWorker';

let workerInstance: Worker | null = null;
const pendingRequests = new Map<string, { resolve: (val: any) => void; reject: (err: any) => void }>();

let fallbackSearchStore: SearchIndexItem[] = [];

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }

  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('../../workers/cryptoSearchWorker.ts', import.meta.url));

      workerInstance.onmessage = (e: MessageEvent) => {
        const {
          id,
          type,
          result,
          results,
          count,
          error,
          ciphertextBuffer,
          ivBuffer,
          saltBuffer,
          chunkVersion,
          plainBuffer
        } = e.data;
        const pending = pendingRequests.get(id);
        if (!pending) return;

        pendingRequests.delete(id);

        if (type === 'ERROR') {
          pending.reject(new Error(error));
        } else if (type === 'ENCRYPT_SUCCESS' || type === 'DECRYPT_SUCCESS') {
          pending.resolve(result);
        } else if (type === 'ENCRYPT_CHUNK_SUCCESS') {
          pending.resolve({
            ciphertext: new Uint8Array(ciphertextBuffer),
            iv: new Uint8Array(ivBuffer),
            salt: new Uint8Array(saltBuffer),
            version: typeof chunkVersion === 'number' ? chunkVersion : 2
          } as EncryptedBinaryChunk);
        } else if (type === 'DECRYPT_CHUNK_SUCCESS') {
          pending.resolve(plainBuffer as ArrayBuffer);
        } else if (type === 'SEARCH_SUCCESS') {
          pending.resolve(results);
        } else if (type === 'BUILD_INDEX_SUCCESS') {
          pending.resolve(count);
        }
      };

      workerInstance.onerror = (err) => {
        console.warn('CryptoSearchWorker error event:', err);
      };
    } catch (err) {
      console.warn('Failed to initialize CryptoSearchWorker, falling back to main thread:', err);
      workerInstance = null;
    }
  }

  return workerInstance;
}

// 1. Offloaded Generic Data Encryption
export async function workerEncryptData<T = any>(data: T, passphrase: string): Promise<EncryptedPayload> {
  const worker = getWorker();
  if (!worker) {
    return encryptData(data, passphrase);
  }

  const payload = typeof data === 'string' ? data : JSON.stringify(data);

  return new Promise((resolve, reject) => {
    const id = `enc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage({ type: 'ENCRYPT', id, payload, passphrase });
  });
}

// 2. Offloaded Generic Data Decryption
export async function workerDecryptData<T = any>(payload: EncryptedPayload, passphrase: string): Promise<T> {
  const worker = getWorker();
  if (!worker) {
    return decryptData<T>(payload, passphrase);
  }

  return new Promise((resolve, reject) => {
    const id = `dec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    pendingRequests.set(id, {
      resolve: (decryptedString: string) => {
        try {
          resolve(JSON.parse(decryptedString) as T);
        } catch {
          resolve(decryptedString as unknown as T);
        }
      },
      reject
    });
    worker.postMessage({ type: 'DECRYPT', id, encrypted: payload, passphrase });
  });
}

// 3. Offloaded Zero-Copy Binary Chunk Encryption (AES-256-GCM + AAD)
export async function workerEncryptChunk(
  chunkBuffer: ArrayBuffer,
  passphrase: string,
  salt: Uint8Array,
  aadString: string,
  version: number = 2
): Promise<EncryptedBinaryChunk> {
  const worker = getWorker();
  if (!worker) {
    return encryptBinaryChunk(chunkBuffer, passphrase, salt, aadString, version);
  }

  // Copy salt bytes so caller can reuse the same salt Uint8Array across all chunks of a book
  const saltCopy = new Uint8Array(salt).buffer;

  return new Promise((resolve, reject) => {
    const id = `echk-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage(
      {
        type: 'ENCRYPT_CHUNK',
        id,
        chunkBuffer,
        passphrase,
        saltBytes: saltCopy,
        aadString,
        chunkVersion: version
      },
      [chunkBuffer, saltCopy]
    );
  });
}

// 4. Offloaded Zero-Copy Binary Chunk Decryption (AES-256-GCM + AAD)
export async function workerDecryptChunk(
  ciphertext: Uint8Array,
  iv: Uint8Array,
  salt: Uint8Array,
  passphrase: string,
  aadString: string,
  version: number = 1
): Promise<ArrayBuffer> {
  const worker = getWorker();
  if (!worker) {
    return decryptBinaryChunk(ciphertext, iv, salt, passphrase, aadString, version);
  }

  const cipherBuf = new Uint8Array(ciphertext).buffer;
  const ivBuf = new Uint8Array(iv).buffer;
  const saltBuf = new Uint8Array(salt).buffer;

  return new Promise((resolve, reject) => {
    const id = `dchk-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage(
      {
        type: 'DECRYPT_CHUNK',
        id,
        chunkBuffer: cipherBuf,
        ivBytes: ivBuf,
        saltBytes: saltBuf,
        passphrase,
        aadString,
        chunkVersion: version
      },
      [cipherBuf, ivBuf, saltBuf]
    );
  });
}

// 5. Offloaded Index Building
export async function workerBuildSearchIndex(items: SearchIndexItem[]): Promise<number> {
  const worker = getWorker();
  if (!worker) {
    fallbackSearchStore = items;
    return items.length;
  }

  return new Promise((resolve, reject) => {
    const id = `idx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage({ type: 'BUILD_INDEX', id, items });
  });
}

// 6. Offloaded Search
export async function workerSearchQuery(query: string, limit = 15): Promise<SearchHit[]> {
  const worker = getWorker();
  if (!worker) {
    if (!query || !query.trim()) return [];
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const hits: SearchHit[] = [];

    for (const item of fallbackSearchStore) {
      const titleLower = item.title.toLowerCase();
      const contentLower = item.content.toLowerCase();
      let score = 0;
      let matchedTermIndex = -1;

      for (const t of terms) {
        if (titleLower.includes(t)) {
          score += 10;
          if (matchedTermIndex === -1) matchedTermIndex = contentLower.indexOf(t);
        }
        if (contentLower.includes(t)) {
          score += 3;
          if (matchedTermIndex === -1) matchedTermIndex = contentLower.indexOf(t);
        }
      }

      if (score > 0) {
        let snippet = '';
        if (matchedTermIndex >= 0) {
          const start = Math.max(0, matchedTermIndex - 30);
          const end = Math.min(item.content.length, matchedTermIndex + 80);
          const rawSlice = item.content.substring(start, end);
          snippet = (start > 0 ? '...' : '') + rawSlice + (end < item.content.length ? '...' : '');
        } else {
          snippet = item.content.substring(0, 100) + '...';
        }
        hits.push({
          id: item.id,
          category: item.category,
          title: item.title,
          snippet,
          sourceRef: item.sourceRef,
          score
        });
      }
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit);
  }

  return new Promise((resolve, reject) => {
    const id = `srch-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage({ type: 'SEARCH', id, query, limit });
  });
}
