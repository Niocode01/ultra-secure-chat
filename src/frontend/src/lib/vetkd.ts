// Real IC vetKD integration using @dfinity/vetkeys
// All authorized participants derive the same shared key for a room via IC vetKD protocol.
// Key material comes from the Internet Computer's distributed threshold key system —
// not from local SHA-256 hashing. Only authorized participants can obtain an EncryptedVetKey
// from the backend; decryption without IC authorization is cryptographically impossible.

import {
  DerivedPublicKey,
  EncryptedVetKey,
  TransportSecretKey,
} from "@dfinity/vetkeys";
import type { Principal } from "@icp-sdk/core/principal";

/** True when using real IC vetKD, not a local SHA-256 simulation. */
export const IS_USING_REAL_VETKD = true;

/**
 * Thrown when the vetKD protocol is unavailable on the current IC subnet.
 * This typically means the canister is deployed on a subnet that does not
 * have the vetKD master key installed (not subnet 2fq7c).
 */
export class VetKDSubnetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VetKDSubnetError";
  }
}

/**
 * Returns true if the given error is a VetKDSubnetError, either by instance
 * check or by inspecting the error message for known subnet-limitation strings.
 */
export function IS_VETKD_SUBNET_ERROR(error: Error): boolean {
  if (error instanceof VetKDSubnetError) return true;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("vetkd unavailable") ||
    msg.includes("vetKD unavailable".toLowerCase()) ||
    (msg.includes("vetkd") && msg.includes("unavailable")) ||
    msg.includes("vetkd_public_key") ||
    (msg.includes("vetkd") && msg.includes("subnet"))
  );
}

// ─── Actor interface (subset used for vetKD calls) ─────────────────────────────

interface VetKDCapableActor {
  getVetKDPublicKey(): Promise<
    { __kind__: "ok"; ok: Uint8Array } | { __kind__: "err"; err: string }
  >;
  getEncryptedVetKey(
    roomId: string,
    transportPublicKey: Uint8Array,
  ): Promise<
    { __kind__: "ok"; ok: Uint8Array } | { __kind__: "err"; err: string }
  >;
  getEncryptedDMVetKey(
    otherPrincipal: Principal,
    transportPublicKey: Uint8Array,
  ): Promise<
    { __kind__: "ok"; ok: Uint8Array } | { __kind__: "err"; err: string }
  >;
}

// ─── Real vetKD derivation ─────────────────────────────────────────────────────

/**
 * Derives a shared room encryption key using real IC vetKD.
 *
 * Protocol:
 *   1. Generate an ephemeral TransportSecretKey (stays in memory only).
 *   2. Fetch the canister's DerivedPublicKey from the backend (the IC verification key).
 *   3. Request an EncryptedVetKey from the backend for this room, authenticated by
 *      the caller's Internet Identity — only room members receive a valid response.
 *   4. Decrypt and verify the EncryptedVetKey using the TransportSecretKey.
 *   5. Derive a 64-byte symmetric key from the VetKey using a domain-separated HKDF.
 *
 * Security guarantees:
 *   - All authorized participants derive the EXACT same key for a room (same context).
 *   - The IC backend enforces membership: non-members get an error, not an encrypted key.
 *   - The TransportSecretKey is ephemeral — discarded after derivation, never stored.
 *   - Key material never leaves the browser in plaintext.
 *
 * @throws "You are not a member of this room" when backend returns not_authorized.
 * @throws "Secure connection unavailable — please try again" on IC API failures.
 */
export async function deriveRealVetkey(
  actor: VetKDCapableActor,
  roomId: string,
): Promise<string> {
  // 1. Ephemeral transport key — only used to unwrap the IC response
  const transportSecretKey = TransportSecretKey.random();
  const transportPublicKeyBytes = transportSecretKey.publicKeyBytes();

  // 2. Fetch the canister-level verification key (DerivedPublicKey)
  let derivedPublicKey: DerivedPublicKey;
  try {
    const publicKeyResult = await actor.getVetKDPublicKey();
    if (publicKeyResult.__kind__ === "err") {
      const errMsg = publicKeyResult.err;
      // Detect subnet limitation — vetKD is only available on specific IC subnets
      if (
        errMsg.toLowerCase().includes("vetkd unavailable") ||
        errMsg.toLowerCase().includes("vetkd") ||
        errMsg.toLowerCase().includes("unavailable")
      ) {
        throw new VetKDSubnetError(
          `vetKD no está disponible en este servidor: ${errMsg}`,
        );
      }
      throw new Error(`IC vetKD public key error: ${errMsg}`);
    }
    derivedPublicKey = DerivedPublicKey.deserialize(publicKeyResult.ok);
  } catch (error) {
    if (error instanceof VetKDSubnetError) throw error;
    if (error instanceof Error && error.message.includes("IC vetKD")) {
      throw error;
    }
    throw new Error("Secure connection unavailable — please try again");
  }

  // 3. Request the EncryptedVetKey for this room (access-gated by backend)
  let encryptedVetKeyBytes: Uint8Array;
  try {
    const vetKeyResult = await actor.getEncryptedVetKey(
      roomId,
      transportPublicKeyBytes,
    );
    if (vetKeyResult.__kind__ === "err") {
      const errMsg = vetKeyResult.err;
      if (
        errMsg.toLowerCase().includes("vetkd unavailable") ||
        errMsg.toLowerCase().includes("vetkd") ||
        errMsg.toLowerCase().includes("unavailable")
      ) {
        throw new VetKDSubnetError(
          `vetKD no está disponible en este servidor: ${errMsg}`,
        );
      }
      if (
        errMsg.toLowerCase().includes("not_authorized") ||
        errMsg.toLowerCase().includes("not authorized") ||
        errMsg.toLowerCase().includes("unauthorized")
      ) {
        throw new Error("You are not a member of this room");
      }
      throw new Error(`IC vetKD key error: ${errMsg}`);
    }
    encryptedVetKeyBytes = vetKeyResult.ok;
  } catch (error) {
    if (error instanceof VetKDSubnetError) throw error;
    if (
      error instanceof Error &&
      (error.message.includes("You are not a member") ||
        error.message.includes("IC vetKD key error"))
    ) {
      throw error;
    }
    throw new Error("Secure connection unavailable — please try again");
  }

  // 4. Decrypt and verify the EncryptedVetKey
  //    context must match what the backend passed to vetkd_derive_key:
  //    context = Text.encodeUtf8("ultra_secure_chat_v1_room")
  const context = new TextEncoder().encode("ultra_secure_chat_v1_room");
  let vetKey: import("@dfinity/vetkeys").VetKey;
  try {
    const encryptedVetKey = EncryptedVetKey.deserialize(encryptedVetKeyBytes);
    vetKey = encryptedVetKey.decryptAndVerify(
      transportSecretKey,
      derivedPublicKey,
      context,
    );
  } catch (error) {
    if (error instanceof VetKDSubnetError) throw error;
    throw new Error(
      `Failed to decrypt vetKey: ${
        error instanceof Error ? error.message : "Verification failed"
      }`,
    );
  }

  // 5. Derive a 64-byte symmetric key and encode as base64 for use in PBKDF2
  const symmetricKeyBytes = vetKey.deriveSymmetricKey(
    "ultra-secure-chat-room-key",
    64,
  );
  return uint8ArrayToBase64(symmetricKeyBytes);
}

/**
 * Derives an encryption key for a direct message (DM) conversation using real IC vetKD.
 *
 * Identical flow to deriveRealVetkey but uses getEncryptedDMVetKey — the backend
 * gates access based on whether the caller is a participant in the DM conversation.
 *
 * @throws "You are not a member of this conversation" when backend returns not_authorized.
 * @throws "Secure connection unavailable — please try again" on IC API failures.
 */
export async function deriveRealDMVetkey(
  actor: VetKDCapableActor,
  otherPrincipal: Principal,
): Promise<string> {
  const transportSecretKey = TransportSecretKey.random();
  const transportPublicKeyBytes = transportSecretKey.publicKeyBytes();

  let derivedPublicKey: DerivedPublicKey;
  try {
    const publicKeyResult = await actor.getVetKDPublicKey();
    if (publicKeyResult.__kind__ === "err") {
      const errMsg = publicKeyResult.err;
      // Detect subnet limitation
      if (
        errMsg.toLowerCase().includes("vetkd unavailable") ||
        errMsg.toLowerCase().includes("vetkd") ||
        errMsg.toLowerCase().includes("unavailable")
      ) {
        throw new VetKDSubnetError(
          `vetKD no está disponible en este servidor: ${errMsg}`,
        );
      }
      throw new Error(`IC vetKD public key error: ${errMsg}`);
    }
    derivedPublicKey = DerivedPublicKey.deserialize(publicKeyResult.ok);
  } catch (error) {
    if (error instanceof VetKDSubnetError) throw error;
    if (error instanceof Error && error.message.includes("IC vetKD")) {
      throw error;
    }
    throw new Error("Secure connection unavailable — please try again");
  }

  let encryptedVetKeyBytes: Uint8Array;
  try {
    const vetKeyResult = await actor.getEncryptedDMVetKey(
      otherPrincipal,
      transportPublicKeyBytes,
    );
    if (vetKeyResult.__kind__ === "err") {
      const errMsg = vetKeyResult.err;
      if (
        errMsg.toLowerCase().includes("vetkd unavailable") ||
        errMsg.toLowerCase().includes("vetkd") ||
        errMsg.toLowerCase().includes("unavailable")
      ) {
        throw new VetKDSubnetError(
          `vetKD no está disponible en este servidor: ${errMsg}`,
        );
      }
      if (
        errMsg.toLowerCase().includes("not_authorized") ||
        errMsg.toLowerCase().includes("not authorized") ||
        errMsg.toLowerCase().includes("unauthorized")
      ) {
        throw new Error("You are not a member of this conversation");
      }
      throw new Error(`IC vetKD DM key error: ${errMsg}`);
    }
    encryptedVetKeyBytes = vetKeyResult.ok;
  } catch (error) {
    if (error instanceof VetKDSubnetError) throw error;
    if (
      error instanceof Error &&
      (error.message.includes("You are not a member") ||
        error.message.includes("IC vetKD DM key error"))
    ) {
      throw error;
    }
    throw new Error("Secure connection unavailable — please try again");
  }

  // context must match what the backend passed to vetkd_derive_key:
  //    context = Text.encodeUtf8("ultra_secure_chat_v1_dm")
  const context = new TextEncoder().encode("ultra_secure_chat_v1_dm");
  let vetKey: import("@dfinity/vetkeys").VetKey;
  try {
    const encryptedVetKey = EncryptedVetKey.deserialize(encryptedVetKeyBytes);
    vetKey = encryptedVetKey.decryptAndVerify(
      transportSecretKey,
      derivedPublicKey,
      context,
    );
  } catch (error) {
    if (error instanceof VetKDSubnetError) throw error;
    throw new Error(
      `Failed to decrypt DM vetKey: ${
        error instanceof Error ? error.message : "Verification failed"
      }`,
    );
  }

  const symmetricKeyBytes = vetKey.deriveSymmetricKey(
    "ultra-secure-chat-dm-key",
    64,
  );
  return uint8ArrayToBase64(symmetricKeyBytes);
}

// ─── Deprecated local-hash functions (kept for reference only) ─────────────────

/**
 * @deprecated Uses local SHA-256 hash only. Use deriveRealVetkey() for real IC vetKD.
 * Kept for backward-compatibility reference. Not used by any live code path.
 */
export async function deriveVetkey(
  _userPrincipal: Principal,
  derivationPath: string,
  sessionSalt: Uint8Array,
): Promise<string> {
  if (!derivationPath || derivationPath.trim().length === 0) {
    throw new Error("Invalid derivation path: empty or undefined");
  }
  if (!sessionSalt || sessionSalt.length === 0) {
    throw new Error("Invalid session salt: empty or undefined");
  }
  const normalizedPath = derivationPath.trim();
  const encoder = new TextEncoder();
  const pathBytes = encoder.encode(normalizedPath);
  const combined = new Uint8Array(pathBytes.length + sessionSalt.length);
  combined.set(pathBytes, 0);
  combined.set(sessionSalt, pathBytes.length);
  const hashBuffer = await crypto.subtle.digest("SHA-256", combined);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * @deprecated Uses local SHA-256 hash only. Use deriveRealVetkey() for real IC vetKD.
 */
export async function deriveVetkeyWithProgress(
  userPrincipal: Principal,
  derivationPath: string,
  sessionSalt: Uint8Array,
  onProgress?: (percentage: number) => void,
): Promise<string> {
  if (onProgress) {
    onProgress(25);
    await new Promise((resolve) => setTimeout(resolve, 80));
    onProgress(50);
    await new Promise((resolve) => setTimeout(resolve, 80));
    onProgress(75);
  }
  const vetkey = await deriveVetkey(userPrincipal, derivationPath, sessionSalt);
  if (onProgress) onProgress(100);
  return vetkey;
}

// ─── Utility functions ─────────────────────────────────────────────────────────

export function isValidDerivationPath(path: string): boolean {
  if (!path || typeof path !== "string") return false;
  return /^[a-zA-Z0-9_-]+$/.test(path.trim());
}

export function generateDerivationPath(): string {
  try {
    const randomBytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(randomBytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return Date.now().toString(36) + Math.random().toString(36).substring(2);
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}
