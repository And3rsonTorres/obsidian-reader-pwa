// Web Worker for Client-Side Crypto & Full-Text Search
// Runs in background thread to prevent any UI blocking or frame drops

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

// Inverted token index & store
let searchStore: SearchIndexItem[] = [];

// Helper: derive AES-GCM key from passphrase using PBKDF2
async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await self.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return await self.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as any,
      iterations: 100000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

// Web Worker message listener
self.onmessage = async (e: MessageEvent) => {
  const { type, id, payload, passphrase, encrypted, items, query, limit } = e.data;

  try {
    switch (type) {
      case 'ENCRYPT': {
        const salt = self.crypto.getRandomValues(new Uint8Array(16));
        const iv = self.crypto.getRandomValues(new Uint8Array(12));
        const key = await deriveKey(passphrase, salt);

        const enc = new TextEncoder();
        const encodedData = enc.encode(payload);

        const cipherBuffer = await self.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv: iv as any },
          key,
          encodedData
        );

        // Convert to base64
        const ciphertextB64 = btoa(String.fromCharCode(...new Uint8Array(cipherBuffer)));
        const ivB64 = btoa(String.fromCharCode(...iv));
        const saltB64 = btoa(String.fromCharCode(...salt));

        self.postMessage({
          type: 'ENCRYPT_SUCCESS',
          id,
          result: { ciphertext: ciphertextB64, iv: ivB64, salt: saltB64, version: 1 }
        });
        break;
      }

      case 'DECRYPT': {
        const saltBytes = Uint8Array.from(atob(encrypted.salt), c => c.charCodeAt(0));
        const ivBytes = Uint8Array.from(atob(encrypted.iv), c => c.charCodeAt(0));
        const cipherBytes = Uint8Array.from(atob(encrypted.ciphertext), c => c.charCodeAt(0));

        const key = await deriveKey(passphrase, saltBytes);

        const decryptedBuffer = await self.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: ivBytes as any },
          key,
          cipherBytes as any
        );

        const dec = new TextDecoder();
        const decryptedString = dec.decode(decryptedBuffer);

        self.postMessage({
          type: 'DECRYPT_SUCCESS',
          id,
          result: decryptedString
        });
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
            // Generate surrounding contextual snippet with matched highlight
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

        // Sort descending by score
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
      error: err.message || 'Worker processing error'
    });
  }
};
