/**
 * Client-side AES-GCM encryption helper for optional personal password hints.
 *
 * Security invariants:
 * - Zero hardcoded secrets or literal user credentials in source code.
 * - Uses Web Crypto API (PBKDF2-SHA256 100k iterations + AES-GCM 256-bit) with a fresh
 *   random 16-byte salt and 12-byte IV on every save.
 * - Plaintext is never persisted to Firestore, localStorage, or console logs.
 */

export interface EncryptedHintEnvelope {
  hintCiphertext: string;
  hintIv: string;
  hintSalt: string;
}

const PBKDF2_ITERATIONS = 100_000;
const KEY_CONTEXT_TAG = 'project-city:hint-envelope:v1';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(ownerUid: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`${ownerUid}:${KEY_CONTEXT_TAG}`),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptPasswordHint(
  ownerUid: string,
  plaintext: string,
): Promise<EncryptedHintEnvelope> {
  const clean = plaintext.trim().slice(0, 120);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(ownerUid, salt);

  const encoded = new TextEncoder().encode(clean);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
    key,
    encoded,
  );

  return {
    hintCiphertext: toBase64(new Uint8Array(cipherBuffer)),
    hintIv: toBase64(iv),
    hintSalt: toBase64(salt),
  };
}

export async function decryptPasswordHint(
  ownerUid: string,
  envelope: EncryptedHintEnvelope,
): Promise<string | null> {
  if (!envelope.hintCiphertext || !envelope.hintIv || !envelope.hintSalt) {
    return null;
  }
  try {
    const salt = fromBase64(envelope.hintSalt);
    const iv = fromBase64(envelope.hintIv);
    const cipherBytes = fromBase64(envelope.hintCiphertext);
    const key = await deriveAesKey(ownerUid, salt);

    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
      key,
      cipherBytes.buffer as ArrayBuffer,
    );

    return new TextDecoder().decode(plainBuffer);
  } catch {
    return null;
  }
}
