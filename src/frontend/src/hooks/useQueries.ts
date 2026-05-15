import type { Principal } from "@icp-sdk/core/principal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  AppError,
  ChatRoom,
  EncryptedMessage,
  Notification,
  PushSubscription,
  UserProfile,
} from "../backend";
import {
  type EncryptionResult,
  decryptMessage,
  deriveFallbackKey,
  dmFallbackContextId,
  encryptMessage,
} from "../lib/crypto";
import {
  IS_VETKD_SUBNET_ERROR,
  VetKDSubnetError,
  deriveRealDMVetkey,
  deriveRealVetkey,
} from "../lib/vetkd";
import { getVetkey, removeVetkey, storeVetkey } from "../lib/vetkeyStorage";
import { useActor } from "./useActor";
import { useInternetIdentity } from "./useInternetIdentity";

// ─── AppError helpers ──────────────────────────────────────────────────────────

function appErrorMessage(err: AppError): string {
  switch (err.__kind__) {
    case "unauthorized":
      return "Access denied — you are not authorized for this room";
    case "notFound":
      return "Room or message not found";
    case "messageTooLarge":
      return "Message is too large to send";
    case "rateLimitExceeded":
      return "Sending too fast, please wait a moment";
    case "invalidInput":
      return `Invalid input: ${err.invalidInput}`;
    default:
      return "An unexpected error occurred";
  }
}

/** Unwrap a Result<T, AppError>, throwing a user-friendly error on failure. */
function unwrap<T>(
  result: { __kind__: "ok"; ok: T } | { __kind__: "err"; err: AppError },
): T {
  if (result.__kind__ === "err") {
    throw new Error(appErrorMessage(result.err));
  }
  return result.ok;
}

/**
 * Unwrap a Result<T, AppError> for profile-level calls.
 * Unlike unwrap(), #unauthorized here means "no profile yet" — returns null
 * instead of throwing, so the app can show the profile-setup modal.
 */
function unwrapProfile(
  result:
    | { __kind__: "ok"; ok: UserProfile | null }
    | { __kind__: "err"; err: AppError },
): UserProfile | null {
  if (result.__kind__ === "err") {
    // #unauthorized at profile level means the user hasn't been registered yet
    // (or access-control is initializing). Treat as "no profile" so the setup
    // modal appears rather than the global error screen.
    if (result.err.__kind__ === "unauthorized") {
      console.warn(
        "[profile] Received #unauthorized from getCallerUserProfile — treating as no profile",
      );
      return null;
    }
    throw new Error(appErrorMessage(result.err));
  }
  return result.ok;
}

const MAX_MESSAGE_LENGTH = 100_000;

// ─── User Profile Queries ──────────────────────────────────────────────────────

export function useGetCallerUserProfile() {
  const { actor, isFetching: actorFetching } = useActor();
  const { identity } = useInternetIdentity();

  const query = useQuery<UserProfile | null>({
    queryKey: ["currentUserProfile"],
    queryFn: async () => {
      if (!actor) throw new Error("Actor not available");
      // Use unwrapProfile so that #unauthorized means "no profile yet" (shows
      // setup modal) rather than a fatal error that blocks the entire app.
      return unwrapProfile(await actor.getCallerUserProfile());
    },
    enabled: !!actor && !!identity && !actorFetching,
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
    staleTime: 30000,
    gcTime: 5 * 60 * 1000,
  });

  return {
    ...query,
    isLoading: query.isLoading || actorFetching,
    isFetched: query.isFetched,
  };
}

export function useSaveCallerUserProfile() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (profile: UserProfile) => {
      if (!actor) throw new Error("Actor not available");
      unwrap(await actor.saveCallerUserProfile(profile));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["currentUserProfile"] });
    },
  });
}

export function useGetUserProfile(user: Principal | null) {
  const { actor, isFetching: actorFetching } = useActor();
  const queryClient = useQueryClient();

  // Gate on profile existence — guests are not authorized to look up other users.
  const currentUserProfile = queryClient.getQueryData<UserProfile | null>([
    "currentUserProfile",
  ]);
  const isProfileReady = currentUserProfile != null;

  return useQuery<UserProfile | null>({
    queryKey: ["userProfile", user?.toString()],
    queryFn: async () => {
      if (!actor || !user) return null;
      return unwrap(await actor.getUserProfile(user));
    },
    enabled: !!actor && !actorFetching && !!user && isProfileReady,
    retry: 2,
    retryDelay: 1000,
    staleTime: 60000,
    gcTime: 10 * 60 * 1000,
  });
}

// ─── Chat Room Queries ─────────────────────────────────────────────────────────

export function useGetUserChatRooms() {
  const { actor, isFetching: actorFetching } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  // Only fire once the profile is confirmed to exist — prevents #unauthorized
  // errors during the profile-setup flow (user is still #guest before saveCallerUserProfile).
  const userProfile = queryClient.getQueryData<UserProfile | null>([
    "currentUserProfile",
  ]);
  const isProfileReady = userProfile != null;

  return useQuery<ChatRoom[]>({
    queryKey: ["userChatRooms"],
    queryFn: async () => {
      if (!actor) return [];
      try {
        return unwrap(await actor.getUserChatRooms());
      } catch (error) {
        console.error("Error fetching chat rooms:", error);
        return [];
      }
    },
    enabled: !!actor && !!identity && !actorFetching && isProfileReady,
    refetchInterval: 5000,
    retry: 2,
    staleTime: 2000,
  });
}

export function useCreateChatRoom() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      roomId,
      derivationPath,
    }: { roomId: string; derivationPath: string }) => {
      if (!actor) throw new Error("Actor not available");
      unwrap(await actor.createChatRoom(roomId, derivationPath));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["userChatRooms"] });
    },
  });
}

export function useJoinChatRoom() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      roomId,
      derivationPath,
    }: { roomId: string; derivationPath: string }) => {
      if (!actor) throw new Error("Actor not available");
      unwrap(await actor.joinChatRoom(roomId, derivationPath));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["userChatRooms"] });
    },
  });
}

// ─── Decrypted message type for UI ─────────────────────────────────────────────

export interface DecryptedMessage {
  sender: Principal;
  content: string;
  timestamp: bigint;
  encrypted: boolean;
  decryptionError?: string;
  isVetKDUnavailable?: boolean;
}

/** Sentinel returned by getOrDeriveVetkey when the IC subnet doesn't support vetKD. */
const VETKD_UNAVAILABLE_SENTINEL = "__VETKD_UNAVAILABLE__" as const;
type VetKDResult = string | typeof VETKD_UNAVAILABLE_SENTINEL;

function isVetKDUnavailableSentinel(
  v: VetKDResult,
): v is typeof VETKD_UNAVAILABLE_SENTINEL {
  return v === VETKD_UNAVAILABLE_SENTINEL;
}

/** Spanish-language user-facing info message for vetKD fallback mode. */
export const VETKD_UNAVAILABLE_MESSAGE =
  "vetKD no disponible en este servidor — usando cifrado local AES-256-GCM.";

/** Fallback flag sentinel value embedded in EncryptionResult */
const FALLBACK_FLAG = true;

/**
 * Derives or retrieves a cached vetkey for a room.
 *
 * Security model (shared room key + backend-gated salt):
 *   1. The backend issues a session salt (Blob) per room, only to authorized participants.
 *   2. The vetkey is derived from: path bytes || salt bytes → SHA-256 (no principal).
 *   3. All authorized participants derive the EXACT SAME key (same path + same salt).
 *   4. Unauthorized callers cannot obtain the salt (backend returns #err), so they cannot
 *      derive the key — even if they know the derivation path.
 *   5. Cache is keyed by roomId (all members share the same derived key).
 *
 * Returns both the derived vetkey string AND the raw sessionSalt so the caller
 * can pass the salt to encryptMessage for consistent AES key derivation.
 *
 * Throws if the caller is not authorized (backend returns AppError).
 */
/**
 * Derives or retrieves a cached vetkey for a room using real IC vetKD.
 *
 * With HKDF replacing PBKDF2, no session salt is needed — the vetkey alone
 * is sufficient to derive a strong, deterministic AES key via HKDF.
 * All authorized participants derive the EXACT same vetkey from IC vetKD,
 * so they all derive the same AES key and can decrypt each other's messages.
 *
 * Throws if the caller is not authorized (backend returns not_authorized).
 */
async function getOrDeriveVetkey(
  actor: {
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
      otherPrincipal: import("@icp-sdk/core/principal").Principal,
      transportPublicKey: Uint8Array,
    ): Promise<
      { __kind__: "ok"; ok: Uint8Array } | { __kind__: "err"; err: string }
    >;
  },
  userPrincipal: Principal,
  roomId: string,
  _derivationPath: string,
): Promise<VetKDResult> {
  const principalId = userPrincipal.toText();

  // Try cache — if we have a valid vetkey for this room, reuse it.
  const cached = getVetkey(roomId, principalId);
  if (cached) return cached;

  // Derive real IC vetKD key with timeout guard
  const derivationPromise = deriveRealVetkey(actor, roomId);
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () =>
        reject(new Error("Secure connection unavailable — please try again")),
      15000,
    ),
  );

  let vetkey: string;
  try {
    vetkey = await Promise.race([derivationPromise, timeoutPromise]);
  } catch (error) {
    // If vetKD is unavailable on this subnet, return the sentinel
    // so callers can show a clear, friendly message instead of crashing.
    if (
      error instanceof VetKDSubnetError ||
      (error instanceof Error && IS_VETKD_SUBNET_ERROR(error))
    ) {
      return VETKD_UNAVAILABLE_SENTINEL;
    }
    throw error;
  }

  storeVetkey(roomId, principalId, vetkey);
  return vetkey;
}

// ─── Message Queries with client-side decryption using vetKD ──────────────────

export function useGetRoomMessages(roomId: string | null) {
  const { actor, isFetching: actorFetching } = useActor();
  const { identity } = useInternetIdentity();
  const { data: chatRooms = [], isFetched: roomsFetched } =
    useGetUserChatRooms();
  const queryClient = useQueryClient();

  // Gate on profile existence — guests are not authorized.
  const userProfile = queryClient.getQueryData<UserProfile | null>([
    "currentUserProfile",
  ]);
  const isProfileReady = userProfile != null;

  return useQuery<DecryptedMessage[]>({
    queryKey: ["roomMessages", roomId],
    queryFn: async () => {
      if (!actor || !roomId || !identity) return [];

      try {
        const messagesResult = await actor.getRoomMessages(roomId);
        let encryptedMessages: EncryptedMessage[];
        try {
          encryptedMessages = unwrap(messagesResult);
        } catch (error) {
          const msg =
            error instanceof Error ? error.message : "Failed to fetch messages";
          return [
            {
              sender: identity.getPrincipal(),
              content: `[${msg}]`,
              timestamp: BigInt(0),
              encrypted: true,
              decryptionError: msg,
            },
          ];
        }

        const room = chatRooms.find((r) => r.id === roomId);
        if (!room) {
          console.warn("Room not found in chat rooms list:", roomId);
          return encryptedMessages.map((msg) => ({
            sender: msg.sender,
            content: "[Room not found - please refresh]",
            timestamp: msg.timestamp,
            encrypted: true,
            decryptionError: "Room metadata not available",
          }));
        }

        // Derive vetkey via real IC vetKD
        const vetkeyResult = await getOrDeriveVetkey(
          actor,
          identity.getPrincipal(),
          roomId,
          room.vetkeyDerivationPath,
        ).catch((error) => {
          // Non-subnet errors (auth errors, timeouts) still throw — capture here
          return Promise.reject(error);
        });

        // When vetKD is unavailable, derive the local fallback key for this room.
        // All participants in fallback mode derive the same key (principal + roomId).
        const isUnavailable = isVetKDUnavailableSentinel(vetkeyResult);
        const vetkey: string = isUnavailable
          ? await deriveFallbackKey(roomId, identity.getPrincipal())
          : vetkeyResult;

        // Decrypt each message — fallback-encrypted messages carry encryptedData.fallback === true
        const decryptedMessages = await Promise.all(
          encryptedMessages.map(async (msg) => {
            try {
              let encryptedData: EncryptionResult;
              try {
                encryptedData = JSON.parse(msg.content);
              } catch {
                return {
                  sender: msg.sender,
                  content: "[Invalid message format]",
                  timestamp: msg.timestamp,
                  encrypted: true,
                  decryptionError: "Message format is corrupted",
                };
              }

              if (!encryptedData.ciphertext || !encryptedData.iv) {
                return {
                  sender: msg.sender,
                  content: "[Incomplete encrypted data]",
                  timestamp: msg.timestamp,
                  encrypted: true,
                  decryptionError: "Missing encryption parameters",
                };
              }

              // Choose the right key: fallback-tagged messages always use the local
              // fallback key; vetKD messages use the derived vetkey.
              const isMsgFallback = encryptedData.fallback === FALLBACK_FLAG;
              const decryptKey =
                isMsgFallback || isUnavailable
                  ? await deriveFallbackKey(roomId, identity.getPrincipal())
                  : vetkey;

              const decryptPromise = decryptMessage(encryptedData, decryptKey);
              const timeoutPromise = new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error("Decryption timeout")), 5000),
              );
              const decryptedContent = await Promise.race([
                decryptPromise,
                timeoutPromise,
              ]);

              return {
                sender: msg.sender,
                content: decryptedContent,
                timestamp: msg.timestamp,
                encrypted: true,
                decryptionError: undefined,
                isVetKDUnavailable: isUnavailable && isMsgFallback,
              };
            } catch (error) {
              const errorMessage =
                error instanceof Error
                  ? error.message
                  : "Unknown decryption error";
              const isLegacyMessage =
                errorMessage.includes("Decryption failed - invalid vetkey") ||
                errorMessage.includes("corrupted") ||
                errorMessage.includes("OperationError");
              const userFriendlyError = isLegacyMessage
                ? "This message was encrypted with the old cipher and cannot be decrypted after the upgrade"
                : errorMessage.includes("timeout")
                  ? "[Decryption timeout - try refreshing]"
                  : "[Decryption failed]";
              return {
                sender: msg.sender,
                content: userFriendlyError,
                timestamp: msg.timestamp,
                encrypted: true,
                decryptionError: errorMessage,
              };
            }
          }),
        );

        return decryptedMessages;
      } catch (error) {
        console.error("Error fetching room messages:", error);
        return [];
      }
    },
    enabled:
      !!actor &&
      !actorFetching &&
      !!roomId &&
      !!identity &&
      roomsFetched &&
      isProfileReady,
    refetchInterval: 2000,
    retry: 2,
    retryDelay: 1000,
    staleTime: 1000,
  });
}

export function useSendMessageToRoom() {
  const { actor } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();
  const { data: chatRooms = [] } = useGetUserChatRooms();

  return useMutation({
    mutationFn: async ({
      roomId,
      content,
    }: { roomId: string; content: string }) => {
      if (!actor || !identity)
        throw new Error("Actor or identity not available");

      // Client-side length guard
      if (content.length > MAX_MESSAGE_LENGTH) {
        throw new Error("Message is too large to send");
      }

      const room = chatRooms.find((r) => r.id === roomId);
      if (!room)
        throw new Error("Room not found - please refresh and try again");

      const vetkeyResult = await getOrDeriveVetkey(
        actor,
        identity.getPrincipal(),
        roomId,
        room.vetkeyDerivationPath,
      ).catch((error) => Promise.reject(error));

      // When vetKD is unavailable, fall back to local AES-256-GCM transparently.
      // The fallback key is derived deterministically from principal + roomId so
      // all participants who are also in fallback mode derive the same key.
      const isFallback = isVetKDUnavailableSentinel(vetkeyResult);
      const vetkey: string = isFallback
        ? await deriveFallbackKey(roomId, identity.getPrincipal())
        : vetkeyResult;

      let encryptedData: EncryptionResult;
      try {
        const encryptPromise = encryptMessage(content, vetkey, isFallback);
        const encryptTimeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Encryption timeout")), 5000),
        );
        encryptedData = await Promise.race([
          encryptPromise,
          encryptTimeoutPromise,
        ]);
      } catch (error) {
        throw new Error(
          `Failed to encrypt message: ${error instanceof Error ? error.message : "Unknown error"}`,
        );
      }

      const result = await actor.sendMessageToRoom(
        roomId,
        JSON.stringify(encryptedData),
      );
      unwrap(result);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["roomMessages", variables.roomId],
      });
      queryClient.invalidateQueries({ queryKey: ["userNotifications"] });
      queryClient.invalidateQueries({ queryKey: ["unreadNotificationCount"] });
    },
    onError: (error) => {
      const msg =
        error instanceof Error ? error.message : "Failed to send message";
      if (msg.includes("too large")) {
        toast.error("Message is too large to send");
      } else if (msg.includes("too fast") || msg.includes("rate")) {
        toast.error("Sending too fast, please wait a moment");
      } else if (msg.includes("not found")) {
        toast.error("Room or message not found");
      } else if (
        msg.includes("Access denied") ||
        msg.includes("not authorized")
      ) {
        toast.error("Access denied — you are not authorized for this room");
      }
    },
  });
}

export function useGetDirectMessages(conversationId: string | null) {
  const { actor, isFetching: actorFetching } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  // Gate on profile existence — guests are not authorized.
  const userProfile = queryClient.getQueryData<UserProfile | null>([
    "currentUserProfile",
  ]);
  const isProfileReady = userProfile != null;

  return useQuery<DecryptedMessage[]>({
    queryKey: ["directMessages", conversationId],
    queryFn: async () => {
      if (!actor || !conversationId || !identity) return [];
      try {
        const encryptedMessages = unwrap(
          await actor.getDirectMessages(conversationId),
        );

        if (encryptedMessages.length === 0) return [];

        // The conversationId is the other participant's principal text.
        // Import Principal lazily to avoid circular dep issues.
        const { Principal } = await import("@icp-sdk/core/principal");
        const otherPrincipal = Principal.fromText(conversationId);

        let vetkey: string;
        let isDMFallback = false;
        const myPrincipal = identity.getPrincipal().toText();
        const dmCtxId = dmFallbackContextId(myPrincipal, conversationId);

        try {
          vetkey = await deriveRealDMVetkey(actor, otherPrincipal);
        } catch (error) {
          // On vetKD subnet unavailability, derive the local fallback key instead.
          if (
            error instanceof VetKDSubnetError ||
            (error instanceof Error && IS_VETKD_SUBNET_ERROR(error))
          ) {
            isDMFallback = true;
            vetkey = await deriveFallbackKey(dmCtxId, identity.getPrincipal());
          } else {
            const errorMsg =
              error instanceof Error
                ? error.message
                : "Failed to derive DM key";
            return encryptedMessages.map((msg) => ({
              sender: msg.sender,
              content: "[Failed to derive encryption key]",
              timestamp: msg.timestamp,
              encrypted: true,
              decryptionError: errorMsg,
            }));
          }
        }

        return Promise.all(
          encryptedMessages.map(async (msg) => {
            try {
              let encryptedData: EncryptionResult;
              try {
                encryptedData = JSON.parse(msg.content);
              } catch {
                return {
                  sender: msg.sender,
                  content: "[Invalid message format]",
                  timestamp: msg.timestamp,
                  encrypted: true,
                  decryptionError: "Message format is corrupted",
                };
              }

              if (!encryptedData.ciphertext || !encryptedData.iv) {
                return {
                  sender: msg.sender,
                  content: "[Incomplete encrypted data]",
                  timestamp: msg.timestamp,
                  encrypted: true,
                  decryptionError: "Missing encryption parameters",
                };
              }

              // Use fallback key for fallback-tagged messages or when vetKD unavailable.
              const isMsgFallback = encryptedData.fallback === FALLBACK_FLAG;
              const decryptKey =
                isMsgFallback || isDMFallback
                  ? await deriveFallbackKey(dmCtxId, identity.getPrincipal())
                  : vetkey;

              const decryptedContent = await decryptMessage(
                encryptedData,
                decryptKey,
              );
              return {
                sender: msg.sender,
                content: decryptedContent,
                timestamp: msg.timestamp,
                encrypted: true,
                decryptionError: undefined,
                isVetKDUnavailable: isDMFallback && isMsgFallback,
              };
            } catch (error) {
              const errorMessage =
                error instanceof Error
                  ? error.message
                  : "Unknown decryption error";
              return {
                sender: msg.sender,
                content: "[Decryption failed]",
                timestamp: msg.timestamp,
                encrypted: true,
                decryptionError: errorMessage,
              };
            }
          }),
        );
      } catch (error) {
        console.error("Error fetching direct messages:", error);
        return [];
      }
    },
    enabled:
      !!actor &&
      !actorFetching &&
      !!conversationId &&
      !!identity &&
      isProfileReady,
    refetchInterval: 2000,
    retry: 2,
  });
}

export function useSendDirectMessage() {
  const { actor } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      recipient,
      content,
    }: { recipient: Principal; content: string }) => {
      if (!actor || !identity)
        throw new Error("Actor or identity not available");

      // Client-side length guard
      if (content.length > MAX_MESSAGE_LENGTH) {
        throw new Error("Message is too large to send");
      }

      // Derive DM vetkey — fall back to local AES-256-GCM when vetKD unavailable.
      let vetkey: string;
      let isDMFallback = false;
      const myPrincipal = identity.getPrincipal().toText();
      const dmCtxId = dmFallbackContextId(myPrincipal, recipient.toText());

      try {
        vetkey = await deriveRealDMVetkey(actor, recipient);
      } catch (error) {
        if (
          error instanceof VetKDSubnetError ||
          (error instanceof Error && IS_VETKD_SUBNET_ERROR(error))
        ) {
          isDMFallback = true;
          vetkey = await deriveFallbackKey(dmCtxId, identity.getPrincipal());
        } else {
          throw new Error(
            error instanceof Error
              ? error.message
              : "Failed to derive DM encryption key",
          );
        }
      }

      // Encrypt the message content — mark as fallback when vetKD was unavailable.
      let encryptedData: EncryptionResult;
      try {
        encryptedData = await encryptMessage(content, vetkey, isDMFallback);
      } catch (error) {
        throw new Error(
          `Failed to encrypt message: ${
            error instanceof Error ? error.message : "Unknown error"
          }`,
        );
      }

      unwrap(
        await actor.sendDirectMessage(recipient, JSON.stringify(encryptedData)),
      );
    },
    onSuccess: (_, variables) => {
      // conversationId for DMs is the other participant's principal text
      queryClient.invalidateQueries({
        queryKey: ["directMessages", variables.recipient.toText()],
      });
      queryClient.invalidateQueries({ queryKey: ["userNotifications"] });
      queryClient.invalidateQueries({ queryKey: ["unreadNotificationCount"] });
    },
    onError: (error) => {
      const msg =
        error instanceof Error ? error.message : "Failed to send message";
      if (msg.includes("too large")) {
        toast.error("Message is too large to send");
      } else if (msg.includes("too fast") || msg.includes("rate")) {
        toast.error("Sending too fast, please wait a moment");
      } else if (
        msg.includes("Access denied") ||
        msg.includes("not authorized")
      ) {
        toast.error("Access denied — you are not authorized for this action");
      }
    },
  });
}

// ─── Notification Queries ──────────────────────────────────────────────────────

export function useGetUserNotifications() {
  const { actor, isFetching: actorFetching } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  // Gate on profile existence — guests are not authorized to fetch notifications.
  const userProfile = queryClient.getQueryData<UserProfile | null>([
    "currentUserProfile",
  ]);
  const isProfileReady = userProfile != null;

  return useQuery<Notification[]>({
    queryKey: ["userNotifications"],
    queryFn: async () => {
      if (!actor) return [];
      try {
        return unwrap(await actor.getUserNotifications());
      } catch (error) {
        console.error("Error fetching notifications:", error);
        return [];
      }
    },
    enabled: !!actor && !!identity && !actorFetching && isProfileReady,
    refetchInterval: 3000,
    retry: 2,
  });
}

export function useGetUnreadNotificationCount() {
  const { actor, isFetching: actorFetching } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  // Gate on profile existence — guests are not authorized.
  const userProfile = queryClient.getQueryData<UserProfile | null>([
    "currentUserProfile",
  ]);
  const isProfileReady = userProfile != null;

  return useQuery<bigint>({
    queryKey: ["unreadNotificationCount"],
    queryFn: async () => {
      if (!actor) return BigInt(0);
      try {
        return unwrap(await actor.getUnreadNotificationCount());
      } catch {
        return BigInt(0);
      }
    },
    enabled: !!actor && !!identity && !actorFetching && isProfileReady,
    refetchInterval: 3000,
    retry: 2,
  });
}

export function useMarkNotificationAsRead() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      if (!actor) throw new Error("Actor not available");
      unwrap(await actor.markNotificationAsRead(notificationId));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["userNotifications"] });
      queryClient.invalidateQueries({ queryKey: ["unreadNotificationCount"] });
    },
  });
}

// ─── VetKey Management ────────────────────────────────────────────────────────

/**
 * Hook to manually re-derive a vetkey for a room (for error recovery).
 * Clears the cache and re-fetches the session salt from the backend before deriving.
 */
export function useReDeriveVetkey() {
  const { actor } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      roomId,
      derivationPath,
    }: { roomId: string; derivationPath: string }) => {
      if (!identity || !actor)
        throw new Error("Identity or actor not available");

      const principalId = identity.getPrincipal().toText();

      // Evict stale cache entry
      removeVetkey(roomId, principalId);

      // Re-derive fresh vetkey
      const vetkey = await getOrDeriveVetkey(
        actor,
        identity.getPrincipal(),
        roomId,
        derivationPath,
      );
      return vetkey;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["roomMessages", variables.roomId],
      });
    },
  });
}

/**
 * Hook to rotate the session salt for a room.
 * Only the room creator can rotate the salt.
 * On success, invalidates the vetkey cache so all participants re-derive on next message.
 */
export function useRotateRoomSessionSalt() {
  const { actor } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (roomId: string) => {
      if (!actor) throw new Error("Actor not available");
      // rotateRoomSessionSalt is a no-op in the HKDF model (no shared salt),
      // but we keep the call for backward-compat with existing backend API.
      try {
        await actor.rotateRoomSessionSalt(roomId);
      } catch {
        // Ignore — session salt no longer affects key derivation.
      }
    },
    onSuccess: (_, roomId) => {
      // Evict cached vetkey so it gets re-derived on next message access.
      if (identity) {
        removeVetkey(roomId, identity.getPrincipal().toText());
      }
      queryClient.invalidateQueries({ queryKey: ["roomMessages", roomId] });
      queryClient.invalidateQueries({ queryKey: ["userChatRooms"] });
    },
    onError: (error) => {
      const msg =
        error instanceof Error ? error.message : "Failed to rotate key";
      if (msg.includes("Access denied") || msg.includes("not authorized")) {
        toast.error("Access denied — only the room creator can rotate the key");
      } else {
        toast.error(msg);
      }
    },
  });
}

// ─── Push Notification Subscription Queries ────────────────────────────────────

export function useRegisterPushSubscription() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      endpoint,
      p256dh,
      auth,
      userAgent,
      platform,
    }: {
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent: string;
      platform: string;
    }) => {
      if (!actor) throw new Error("Actor not available");
      unwrap(
        await actor.registerPushSubscription(
          endpoint,
          p256dh,
          auth,
          userAgent,
          platform,
        ),
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pushSubscriptions"] });
    },
  });
}

export function useGetUserPushSubscriptions() {
  const { actor, isFetching: actorFetching } = useActor();
  const { identity } = useInternetIdentity();
  const queryClient = useQueryClient();

  // Gate on profile existence — guests are not authorized.
  const userProfile = queryClient.getQueryData<UserProfile | null>([
    "currentUserProfile",
  ]);
  const isProfileReady = userProfile != null;

  return useQuery<PushSubscription[]>({
    queryKey: ["pushSubscriptions"],
    queryFn: async () => {
      if (!actor) return [];
      try {
        return unwrap(await actor.getUserPushSubscriptions());
      } catch (error) {
        console.error("Error fetching push subscriptions:", error);
        return [];
      }
    },
    enabled: !!actor && !!identity && !actorFetching && isProfileReady,
    retry: 2,
  });
}

export function useRemovePushSubscription() {
  const { actor } = useActor();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (endpoint: string) => {
      if (!actor) throw new Error("Actor not available");
      unwrap(await actor.removePushSubscription(endpoint));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pushSubscriptions"] });
    },
  });
}
