import { EncryptedPayload, encryptData, decryptData } from '@/lib/crypto/vaultCrypto';
import { SearchIndexItem, SearchHit } from '@/workers/cryptoSearchWorker';

let workerInstance: Worker | null = null;
const pendingRequests = new Map<string, { resolve: (val: any) => void; reject: (err: any) => void }>();

// Fallback search store if worker is not available
let fallbackSearchStore: SearchIndexItem[] = [];

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }

  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('../../workers/cryptoSearchWorker.ts', import.meta.url));

      workerInstance.onmessage = (e: MessageEvent) => {
        const { id, type, result, results, count, error } = e.data;
        const pending = pendingRequests.get(id);
        if (!pending) return;

        pendingRequests.delete(id);

        if (type === 'ERROR') {
          pending.reject(new Error(error));
        } else if (type === 'ENCRYPT_SUCCESS' || type === 'DECRYPT_SUCCESS') {
          pending.resolve(result);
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

// 3. Offloaded Index Building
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

// 4. Offloaded Search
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
          snippet = (start > 0 ? '...' : '') + item.content.substring(start, end) + (end < item.content.length ? '...' : '');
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
