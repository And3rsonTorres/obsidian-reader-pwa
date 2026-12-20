export interface EncryptedPayload {
  ciphertext: string; // base64
  iv: string; // base64
  salt: string; // base64
  version: number;
}

export interface EncryptedBinaryChunk {
  ciphertext: Uint8Array;
  iv: Uint8Array;
  salt: Uint8Array;
  version: number;
}

const ALGORITHM = 'AES-GCM';
// OWASP 2023+ recommendation for PBKDF2-HMAC-SHA256 (v2), while keeping v1 (100k) for backward decryption
const PBKDF2_ITERATIONS_V1 = 100_000;
const PBKDF2_ITERATIONS_V2 = 600_000;
const CURRENT_PAYLOAD_VERSION = 2;

// Session key cache keyed by SHA-256(iterations + passphrase + salt) — never stores raw passphrase strings as Map keys
const derivedKeyCache = new Map<string, CryptoKey>();

/** Drops every in-memory derived key (used by Clear All Data / sign-out). */
export function clearDerivedKeyCache(): void {
  derivedKeyCache.clear();
}

export function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.byteLength));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export function base64ToBuffer(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function computeHashedCacheKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<string> {
  const enc = new TextEncoder();
  const prefixBytes = enc.encode(`${iterations}:${passphrase.length}:${passphrase}:`);
  const combined = new Uint8Array(prefixBytes.length + salt.length);
  combined.set(prefixBytes, 0);
  combined.set(salt, prefixBytes.length);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', combined);
  return bufferToBase64(digest);
}

export async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS_V1
): Promise<CryptoKey> {
  const cacheKey = await computeHashedCacheKey(passphrase, salt, iterations);
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  const subtle = globalThis.crypto.subtle;
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  const key = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: ALGORITHM, length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  if (derivedKeyCache.size > 64) {
    const firstKey = derivedKeyCache.keys().next().value;
    if (firstKey) derivedKeyCache.delete(firstKey);
  }
  derivedKeyCache.set(cacheKey, key);
  return key;
}

export async function encryptData(data: unknown, passphrase: string): Promise<EncryptedPayload> {
  if (!passphrase) {
    throw new Error('Encryption passphrase is required');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS_V2);

  const jsonString = typeof data === 'string' ? data : JSON.stringify(data);
  const encoded = new TextEncoder().encode(jsonString);

  const encryptedBuffer = await globalThis.crypto.subtle.encrypt(
    { name: ALGORITHM, iv: iv as BufferSource },
    key,
    encoded
  );

  return {
    ciphertext: bufferToBase64(encryptedBuffer),
    iv: bufferToBase64(iv),
    salt: bufferToBase64(salt),
    version: CURRENT_PAYLOAD_VERSION
  };
}

export async function decryptData<T = unknown>(payload: EncryptedPayload, passphrase: string): Promise<T> {
  if (!passphrase) {
    throw new Error('Decryption passphrase is required');
  }

  const salt = base64ToBuffer(payload.salt);
  const iv = base64ToBuffer(payload.iv);
  const ciphertext = base64ToBuffer(payload.ciphertext);
  const iterations = (payload.version || 1) >= 2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;

  const key = await deriveAesKey(passphrase, salt, iterations);

  const decryptedBuffer = await globalThis.crypto.subtle.decrypt(
    { name: ALGORITHM, iv: iv as BufferSource },
    key,
    ciphertext as BufferSource
  );

  const decodedString = new TextDecoder().decode(decryptedBuffer);
  try {
    return JSON.parse(decodedString) as T;
  } catch {
    return decodedString as unknown as T;
  }
}

/**
 * Encrypts a binary book chunk with AES-256-GCM, a fresh 12-byte IV,
 * and Additional Authenticated Data (AAD) binding chunk identity against reordering/tampering.
 */
export async function encryptBinaryChunk(
  chunkBuffer: ArrayBuffer,
  passphrase: string,
  salt: Uint8Array,
  aadString: string,
  version: number = CURRENT_PAYLOAD_VERSION
): Promise<EncryptedBinaryChunk> {
  if (!passphrase) {
    throw new Error('Encryption passphrase is required');
  }
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const iterations = version >= 2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;
  const key = await deriveAesKey(passphrase, salt, iterations);
  const additionalData = new TextEncoder().encode(aadString);

  const encrypted = await globalThis.crypto.subtle.encrypt(
    {
      name: ALGORITHM,
      iv: iv as BufferSource,
      additionalData: additionalData as BufferSource
    },
    key,
    chunkBuffer
  );

  return {
    ciphertext: new Uint8Array(encrypted),
    iv,
    salt,
    version
  };
}

/**
 * Decrypts and authenticates a binary book chunk with AES-256-GCM + AAD verification.
 * Defaults to v1 (100k) when version is omitted for legacy chunk rows; v2 uses 600k iterations.
 * Throws OperationError if tampered or wrong passphrase.
 */
export async function decryptBinaryChunk(
  ciphertext: Uint8Array,
  iv: Uint8Array,
  salt: Uint8Array,
  passphrase: string,
  aadString: string,
  version: number = 1
): Promise<ArrayBuffer> {
  if (!passphrase) {
    throw new Error('Decryption passphrase is required');
  }
  const iterations = version >= 2 ? PBKDF2_ITERATIONS_V2 : PBKDF2_ITERATIONS_V1;
  const key = await deriveAesKey(passphrase, salt, iterations);
  const additionalData = new TextEncoder().encode(aadString);

  return await globalThis.crypto.subtle.decrypt(
    {
      name: ALGORITHM,
      iv: iv as BufferSource,
      additionalData: additionalData as BufferSource
    },
    key,
    ciphertext as BufferSource
  );
}
