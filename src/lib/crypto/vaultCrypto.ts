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
}

const ALGORITHM = 'AES-GCM';
const PBKDF2_ITERATIONS = 100000;

// Session key cache keyed by passphrase + base64(salt) so multi-chunk files derive PBKDF2 once
const derivedKeyCache = new Map<string, CryptoKey>();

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

export async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const cacheKey = `${passphrase.length}:${passphrase}:${bufferToBase64(salt)}`;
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
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: ALGORITHM, length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  // Cap cache size to avoid unbounded growth
  if (derivedKeyCache.size > 64) {
    const firstKey = derivedKeyCache.keys().next().value;
    if (firstKey) derivedKeyCache.delete(firstKey);
  }
  derivedKeyCache.set(cacheKey, key);
  return key;
}

export async function encryptData(data: any, passphrase: string): Promise<EncryptedPayload> {
  if (!passphrase) {
    throw new Error('Encryption passphrase is required');
  }

  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);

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
    version: 1
  };
}

export async function decryptData<T = any>(payload: EncryptedPayload, passphrase: string): Promise<T> {
  if (!passphrase) {
    throw new Error('Decryption passphrase is required');
  }

  const salt = base64ToBuffer(payload.salt);
  const iv = base64ToBuffer(payload.iv);
  const ciphertext = base64ToBuffer(payload.ciphertext);

  const key = await deriveAesKey(passphrase, salt);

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
  aadString: string
): Promise<EncryptedBinaryChunk> {
  if (!passphrase) {
    throw new Error('Encryption passphrase is required');
  }
  // Always generate a fresh 12-byte (96-bit) IV per chunk — never reuse (iv, key)
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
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
    salt
  };
}

/**
 * Decrypts and authenticates a binary book chunk with AES-256-GCM + AAD verification.
 * Throws OperationError if tampered or wrong passphrase.
 */
export async function decryptBinaryChunk(
  ciphertext: Uint8Array,
  iv: Uint8Array,
  salt: Uint8Array,
  passphrase: string,
  aadString: string
): Promise<ArrayBuffer> {
  if (!passphrase) {
    throw new Error('Decryption passphrase is required');
  }
  const key = await deriveAesKey(passphrase, salt);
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
