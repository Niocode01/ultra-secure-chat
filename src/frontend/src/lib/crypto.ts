// Client-side encryption/decryption utilities using Web Crypto API
// Vetkeys are used as passwords to derive encryption keys

import type { Principal } from "@icp-sdk/core/principal";

export interface EncryptionResult {
  ciphertext: string;
  iv: string;
  /** Present and true when encrypted with the local AES fallback (vetKD unavailable). */
  fallback?: boolean;
}

/**
 * Derives a deterministic fallback AES-256-GCM key from a principal + contextId.
 *
 * Used when the IC vetKD subnet is unavailable. All participants who are also
 * in fallback mode derive the EXACT same key for the same (principal pair / room),
 * so they can encrypt and decrypt each other's messages.
 *
 * Key derivation: HKDF-SHA-256 over (principal bytes || context bytes).
 * The principal is sorted to be lowest in DM contexts so both sides agree.
 */
export async function deriveFallbackKey(
  contextId: string,
  userPrincipal: Principal,
): Promise<string> {
  const encoder = new TextEncoder();
  // IKM = principal bytes + context bytes concatenated
  const principalBytes = encoder.encode(userPrincipal.toText());
  const contextBytes = encoder.encode(contextId);
  const ikm = new Uint8Array(principalBytes.length + contextBytes.length);
  ikm.set(principalBytes, 0);
  ikm.set(contextBytes, principalBytes.length);

  const keyMaterial = await crypto.subtle.importKey("raw", ikm, "HKDF", false, [
    "deriveKey",
  ]);

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("ultra-secure-chat-fallback-v1"),
      info: encoder.encode(contextId),
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );

  // Export as raw bytes and base64-encode so callers can pass it to encryptMessage / decryptMessage
  const rawKey = await crypto.subtle.exportKey("raw", aesKey);
  return uint8ArrayToBase64(new Uint8Array(rawKey));
}

/**
 * Returns a canonical context ID for a DM conversation.
 * Both participants produce the same string regardless of who initiates.
 */
export function dmFallbackContextId(
  principalA: string,
  principalB: string,
): string {
  const sorted = [principalA, principalB].sort();
  return `dm:${sorted[0]}:${sorted[1]}`;
}

/**
 * Derives a cryptographic key from a vetkey using HKDF.
 * HKDF is appropriate here because the vetkey already has 256 bits of entropy —
 * unlike PBKDF2 which is designed for low-entropy passwords.
 */
async function deriveKey(vetkey: string): Promise<CryptoKey> {
  try {
    if (!vetkey || vetkey.length === 0) {
      throw new Error("Invalid vetkey: empty or undefined");
    }

    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      encoder.encode(vetkey),
      "HKDF",
      false,
      ["deriveKey"],
    );

    return crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        // Fixed zero salt is fine — the IKM (vetkey) already carries full entropy.
        salt: new Uint8Array(32),
        info: new TextEncoder().encode("ultra-secure-chat-aes-key"),
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } catch (error) {
    console.error("Key derivation error:", error);
    throw new Error(
      `Failed to derive encryption key: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
}

/**
 * Encrypts a message using the vetkey.
 * The AES key is derived from the vetkey via HKDF — no session salt needed.
 * All authorized room participants derive the same vetkey via IC vetKD,
 * so they all derive the same AES key and can decrypt any message in the room.
 */
export async function encryptMessage(
  message: string,
  vetkey: string,
  isFallback = false,
): Promise<EncryptionResult> {
  try {
    if (!message || message.length === 0) {
      throw new Error("Invalid message: empty or undefined");
    }
    if (!vetkey || vetkey.length === 0) {
      throw new Error("Invalid vetkey: empty or undefined");
    }

    const encoder = new TextEncoder();
    const data = encoder.encode(message);

    // Random per-message IV ensures each ciphertext is unique even with same key.
    const iv = crypto.getRandomValues(new Uint8Array(12));

    // Derive AES key from vetkey via HKDF
    const key = await deriveKey(vetkey);

    // Encrypt the message
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      data,
    );

    const result: EncryptionResult = {
      ciphertext: arrayBufferToBase64(ciphertext),
      iv: uint8ArrayToBase64(iv),
    };
    if (isFallback) result.fallback = true;
    return result;
  } catch (error) {
    console.error("Encryption error:", error);
    throw new Error(
      `Failed to encrypt message: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
}

/**
 * Decrypts a message using the vetkey.
 * The AES key is derived from the vetkey via HKDF — no salt in payload.
 */
export async function decryptMessage(
  encryptedData: EncryptionResult,
  vetkey: string,
): Promise<string> {
  try {
    // Validate inputs
    if (!encryptedData) {
      throw new Error("Invalid encrypted data: undefined");
    }
    if (!encryptedData.ciphertext || !encryptedData.iv) {
      throw new Error("Invalid encrypted data: missing required fields");
    }
    if (!vetkey || vetkey.length === 0) {
      throw new Error("Invalid vetkey: empty or undefined");
    }

    // Convert from base64
    let ciphertext: ArrayBuffer;
    let iv: Uint8Array;

    try {
      ciphertext = base64ToArrayBuffer(encryptedData.ciphertext);
      iv = base64ToUint8Array(encryptedData.iv);
    } catch (_error) {
      throw new Error(
        "Failed to decode encrypted data - data may be corrupted",
      );
    }

    // Validate decoded data
    if (ciphertext.byteLength === 0 || iv.length === 0) {
      throw new Error("Decoded data is empty - data may be corrupted");
    }

    // Derive key from vetkey via HKDF
    const key = await deriveKey(vetkey);

    // Decrypt the message
    let decrypted: ArrayBuffer;
    try {
      decrypted = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv as BufferSource },
        key,
        ciphertext,
      );
    } catch (_error) {
      throw new Error("Decryption failed - invalid vetkey or corrupted data");
    }

    const decoder = new TextDecoder();
    const result = decoder.decode(decrypted);

    if (!result || result.length === 0) {
      throw new Error("Decrypted message is empty");
    }

    return result;
  } catch (error) {
    console.error("Decryption error:", error);
    if (error instanceof Error) {
      throw error;
    }
    throw new Error("Decryption failed - unknown error");
  }
}

/**
 * Converts ArrayBuffer to base64 string
 */
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  try {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  } catch (_error) {
    throw new Error("Failed to encode to base64");
  }
}

/**
 * Converts Uint8Array to base64 string
 */
function uint8ArrayToBase64(bytes: Uint8Array): string {
  try {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  } catch (_error) {
    throw new Error("Failed to encode to base64");
  }
}

/**
 * Converts base64 string to ArrayBuffer
 */
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch (_error) {
    throw new Error("Failed to decode from base64");
  }
}

/**
 * Converts base64 string to Uint8Array
 */
function base64ToUint8Array(base64: string): Uint8Array {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch (_error) {
    throw new Error("Failed to decode from base64");
  }
}
