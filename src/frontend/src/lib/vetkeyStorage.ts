// Local storage cache for derived vetkeys.
// Keys are stored per roomId — all participants in the same room derive the same
// vetkey via IC vetKD, so caching per-room is both correct and sufficient.
// Entries expire after 24 hours.
//
// v3_real_ prefix marks keys derived from real IC vetKD (not local SHA-256 simulation).
// All old simulated keys (vetkey_, vetkey_v2_) are cleared automatically on module load.

interface StoredVetkey {
  roomId: string;
  vetkey: string;
  timestamp: number;
}

// v3 prefix marks real IC vetKD keys — incompatible with v1/v2 simulated keys
const STORAGE_KEY_PREFIX = "v3_real_";
const VETKEY_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

// Immediately evict all old simulated vetkeys on module load
clearLegacyVetkeys();

function cacheKey(roomId: string): string {
  return `${STORAGE_KEY_PREFIX}${roomId}`;
}

/** Clears all old simulated vetkeys (v1 and v2 prefixes). Called once on load. */
function clearLegacyVetkeys(): void {
  try {
    const keys = Object.keys(localStorage);
    for (const key of keys) {
      if (key.startsWith("vetkey_v2_") || key.startsWith("vetkey_")) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // localStorage may be unavailable in private browsing
  }
}

/**
 * Stores a real IC vetKD-derived key in localStorage, keyed by roomId.
 */
export function storeVetkey(
  roomId: string,
  _principalId: string,
  vetkey: string,
): void {
  try {
    const key = cacheKey(roomId);
    const data: StoredVetkey = {
      roomId,
      vetkey,
      timestamp: Date.now(),
    };
    localStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    console.error("Failed to store vetkey:", error);
  }
}

/**
 * Retrieves a cached real IC vetKD key from localStorage.
 * Returns null if not found or expired.
 */
export function getVetkey(roomId: string, _principalId: string): string | null {
  try {
    const key = cacheKey(roomId);
    const stored = localStorage.getItem(key);
    if (!stored) return null;

    const data: StoredVetkey = JSON.parse(stored);
    if (Date.now() - data.timestamp > VETKEY_EXPIRY_MS) {
      removeVetkey(roomId, "");
      return null;
    }
    return data.vetkey;
  } catch (error) {
    console.error("Failed to retrieve vetkey:", error);
    return null;
  }
}

/**
 * Removes the cached vetkey for a given roomId.
 */
export function removeVetkey(roomId: string, _principalId: string): void {
  try {
    localStorage.removeItem(cacheKey(roomId));
  } catch (error) {
    console.error("Failed to remove vetkey:", error);
  }
}

/**
 * Clears all stored vetkeys (v3 real and any remaining legacy entries).
 */
export function clearAllVetkeys(): void {
  try {
    const keys = Object.keys(localStorage);
    for (const key of keys) {
      if (
        key.startsWith(STORAGE_KEY_PREFIX) ||
        key.startsWith("vetkey_v2_") ||
        key.startsWith("vetkey_")
      ) {
        localStorage.removeItem(key);
      }
    }
  } catch (error) {
    console.error("Failed to clear vetkeys:", error);
  }
}

/**
 * Checks if a cached vetkey exists for the given roomId.
 */
export function hasVetkey(roomId: string, principalId: string): boolean {
  return getVetkey(roomId, principalId) !== null;
}
