import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Hash,
  Key,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { NotificationType } from "../backend";
import { useInternetIdentity } from "../hooks/useInternetIdentity";
import {
  VETKD_UNAVAILABLE_MESSAGE,
  useGetRoomMessages,
  useGetUserChatRooms,
  useGetUserNotifications,
  useGetUserProfile,
  useMarkNotificationAsRead,
  useReDeriveVetkey,
  useRotateRoomSessionSalt,
  useSendMessageToRoom,
} from "../hooks/useQueries";
import type { DecryptedMessage } from "../hooks/useQueries";
import type { ActiveConversation } from "../pages/Dashboard";

const MAX_MESSAGE_LENGTH = 100_000;

interface ChatViewProps {
  conversation: ActiveConversation;
}

export default function ChatView({ conversation }: ChatViewProps) {
  const [message, setMessage] = useState("");
  const [securityStatus, setSecurityStatus] = useState<"normal" | "rotated">(
    "normal",
  );
  const { identity } = useInternetIdentity();
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLInputElement>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const previousMessageCountRef = useRef(0);
  const securityStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const { data: chatRooms = [], isFetched: roomsFetched } =
    useGetUserChatRooms();
  const {
    data: messages = [],
    isLoading,
    refetch,
  } = useGetRoomMessages(conversation.type === "room" ? conversation.id : null);
  const { data: notifications = [] } = useGetUserNotifications();
  const sendMessageMutation = useSendMessageToRoom();
  const markAsReadMutation = useMarkNotificationAsRead();
  const reDeriveVetkeyMutation = useReDeriveVetkey();
  const rotateSessionSaltMutation = useRotateRoomSessionSalt();

  const currentRoom = chatRooms.find((r) => r.id === conversation.id);
  const hasDecryptionErrors = messages.some((msg) => msg.decryptionError);
  const allMessagesFailedDecryption =
    messages.length > 0 && messages.every((msg) => msg.decryptionError);

  // True when some messages were encrypted with the local fallback key (vetKD unavailable on this subnet)
  const isVetKDFallbackActive =
    messages.length > 0 &&
    messages.some((msg) => msg.isVetKDUnavailable === true);

  // True when ALL messages carry the vetKD subnet-unavailable flag (legacy banner condition)
  const isVetKDSubnetUnavailable =
    messages.length > 0 &&
    messages.every((msg) => msg.isVetKDUnavailable === true);

  // Is the current user the room creator?
  const isRoomCreator =
    currentRoom &&
    identity &&
    currentRoom.creator.toString() === identity.getPrincipal().toString();

  // Detect authorization errors specifically
  const isUnauthorized =
    allMessagesFailedDecryption &&
    messages.some(
      (m) =>
        m.decryptionError?.includes("not authorized") ||
        m.decryptionError?.includes("Access denied"),
    );

  // Clean up timer on unmount
  useEffect(() => {
    return () => {
      if (securityStatusTimerRef.current)
        clearTimeout(securityStatusTimerRef.current);
    };
  }, []);

  // Get the viewport element from ScrollArea
  const getScrollViewport = useCallback((): HTMLElement | null => {
    if (!scrollAreaRef.current) return null;
    return scrollAreaRef.current.querySelector(
      "[data-radix-scroll-area-viewport]",
    );
  }, []);

  // Check if user is near bottom of scroll area
  const checkScrollPosition = useCallback(() => {
    const viewport = getScrollViewport();
    if (!viewport) return;
    const { scrollTop, scrollHeight, clientHeight } = viewport;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    const nearBottom = distanceFromBottom < 100;
    setIsNearBottom(nearBottom);
    setShowScrollToBottom(!nearBottom && messages.length > 0);
  }, [getScrollViewport, messages.length]);

  // Mark notifications as read when viewing this conversation
  useEffect(() => {
    const unreadNotifications = notifications.filter(
      (n) =>
        !n.read &&
        n.notificationType === NotificationType.newMessage &&
        n.message.includes(conversation.id),
    );
    for (const notification of unreadNotifications) {
      markAsReadMutation.mutate(notification.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, notifications, markAsReadMutation.mutate]);

  // Set up scroll listener
  useEffect(() => {
    const viewport = getScrollViewport();
    if (!viewport) return;
    viewport.addEventListener("scroll", checkScrollPosition);
    return () => viewport.removeEventListener("scroll", checkScrollPosition);
  }, [checkScrollPosition, getScrollViewport]);

  // Auto-scroll to bottom only if user was already near bottom or on new message send
  useEffect(() => {
    const isNewMessage = messages.length > previousMessageCountRef.current;
    previousMessageCountRef.current = messages.length;
    if (isNewMessage && isNearBottom && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isNearBottom]);

  // Scroll to bottom when switching rooms (initial load for that room)
  const conversationIdRef = useRef(conversation.id);
  useEffect(() => {
    const didSwitch = conversationIdRef.current !== conversation.id;
    conversationIdRef.current = conversation.id;
    if ((didSwitch || messages.length > 0) && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "auto" });
    }
  }, [conversation.id, messages.length]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const scrollToTop = () => {
    const viewport = getScrollViewport();
    if (viewport) {
      viewport.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleReDeriveKey = async () => {
    if (!currentRoom) {
      toast.error("Room information not available");
      return;
    }
    try {
      toast.loading("Re-deriving encryption key...", { id: "rederive" });
      await reDeriveVetkeyMutation.mutateAsync({
        roomId: currentRoom.id,
        derivationPath: currentRoom.vetkeyDerivationPath,
      });
      toast.success("Encryption key re-derived successfully.", {
        id: "rederive",
      });
      await refetch();
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : "Failed to re-derive encryption key";
      toast.error(msg, { id: "rederive" });
    }
  };

  const handleRotateKey = async () => {
    if (!currentRoom) return;
    try {
      toast.loading("Rotating session key...", { id: "rotate" });
      await rotateSessionSaltMutation.mutateAsync(currentRoom.id);
      toast.success("Session key rotated — forward secrecy renewed.", {
        id: "rotate",
      });

      // Show brief "rotated" status indicator
      setSecurityStatus("rotated");
      if (securityStatusTimerRef.current)
        clearTimeout(securityStatusTimerRef.current);
      securityStatusTimerRef.current = setTimeout(
        () => setSecurityStatus("normal"),
        4000,
      );

      await refetch();
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Failed to rotate key";
      toast.error(msg, { id: "rotate" });
    }
  };

  const handleSend = async () => {
    if (!message.trim() || !identity || !currentRoom) return;

    if (message.trim().length > MAX_MESSAGE_LENGTH) {
      toast.warning(
        `Message is too long (${message.trim().length.toLocaleString()} chars). Maximum is ${MAX_MESSAGE_LENGTH.toLocaleString()} characters.`,
      );
      return;
    }

    try {
      await sendMessageMutation.mutateAsync({
        roomId: conversation.id,
        content: message.trim(),
      });
      setMessage("");
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Failed to send message";
      toast.error(msg);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const securityLabel =
    securityStatus === "rotated"
      ? "Key rotated — session renewed"
      : "End-to-end encrypted · identity binding + session salt";

  const securityIcon =
    securityStatus === "rotated" ? (
      <RotateCcw className="h-3 w-3 text-emerald-500" />
    ) : (
      <ShieldCheck className="h-3 w-3 text-green-500" />
    );

  return (
    <div className="flex flex-1 flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2.5 border-b border-border/40 bg-card/30 px-3 py-3 sm:gap-3 sm:px-6 sm:py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 sm:h-10 sm:w-10">
          <Hash className="h-4 w-4 text-primary sm:h-5 sm:w-5" />
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="truncate text-sm font-semibold sm:text-base flex items-center gap-1.5">
            <span className="truncate">{conversation.name}</span>
            <span
              title="End-to-end encrypted"
              aria-label="End-to-end encrypted"
            >
              🔒
            </span>
          </h2>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {currentRoom ? (
              <>
                {securityIcon}
                <span>{securityLabel}</span>
              </>
            ) : roomsFetched ? (
              <>
                <AlertTriangle className="h-3 w-3 text-yellow-500" />
                <span>Room not found</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-3 w-3 text-yellow-500" />
                <span>Loading room data...</span>
              </>
            )}
          </div>
        </div>

        {/* Rotate Key button — room creator only */}
        {isRoomCreator && (
          <Button
            size="sm"
            variant="ghost"
            className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
            onClick={handleRotateKey}
            disabled={rotateSessionSaltMutation.isPending}
            title="Rotate session key (room creator only)"
            aria-label="Rotate session key"
            data-ocid="chat.rotate_key_button"
          >
            {rotateSessionSaltMutation.isPending ? (
              <div className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <RotateCcw className="h-3 w-3" />
            )}
            <span className="hidden sm:inline">Rotate Key</span>
          </Button>
        )}
      </div>

      {/* Messages area */}
      <div className="relative flex-1 min-h-0">
        <ScrollArea className="h-full px-3 sm:px-6" ref={scrollAreaRef}>
          {isLoading ? (
            <div className="flex h-full items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            </div>
          ) : (
            <>
              {!currentRoom && roomsFetched && (
                <Alert variant="destructive" className="mx-auto my-4 max-w-2xl">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Room Not Found</AlertTitle>
                  <AlertDescription>
                    This room is not available. It may have been deleted or you
                    may not have access.
                  </AlertDescription>
                </Alert>
              )}

              {/* vetKD fallback mode banner — shown when subnet doesn't support vetKD but messages still work */}
              {isVetKDFallbackActive && (
                <Alert
                  className="mx-auto my-4 max-w-2xl border-yellow-500/40 bg-yellow-500/8 dark:bg-yellow-900/20"
                  data-ocid="chat.vetkd_unavailable_banner"
                >
                  <AlertTriangle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
                  <AlertTitle className="text-yellow-800 dark:text-yellow-300">
                    Modo de cifrado local activo
                  </AlertTitle>
                  <AlertDescription className="text-yellow-700 dark:text-yellow-400">
                    vetKD no está disponible en este servidor. Los mensajes se
                    cifran localmente con AES-256-GCM. Todos los participantes
                    pueden leer los mensajes normalmente.
                  </AlertDescription>
                </Alert>
              )}

              {/* Full vetKD unavailability — legacy path when ALL messages failed with unavailable flag */}
              {isVetKDSubnetUnavailable && !isVetKDFallbackActive && (
                <Alert
                  variant="destructive"
                  className="mx-auto my-4 max-w-2xl border-yellow-500/50 bg-yellow-500/10 text-yellow-900 dark:text-yellow-200"
                  data-ocid="chat.vetkd_unavailable_banner"
                >
                  <AlertTriangle className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
                  <AlertTitle className="text-yellow-800 dark:text-yellow-300">
                    ⚠️ Cifrado no disponible
                  </AlertTitle>
                  <AlertDescription className="text-yellow-700 dark:text-yellow-400">
                    vetKD no está soportado en el servidor actual. Los mensajes
                    no pueden ser cifrados ni descifrados. Contacta al
                    administrador.
                  </AlertDescription>
                </Alert>
              )}

              {/* Unauthorized error — shown when backend rejects the session salt request */}
              {isUnauthorized && currentRoom && (
                <Alert variant="destructive" className="mx-auto my-4 max-w-2xl">
                  <ShieldOff className="h-4 w-4" />
                  <AlertTitle>Access Denied</AlertTitle>
                  <AlertDescription>
                    You are not a member of this room. Ask the room creator to
                    invite you.
                  </AlertDescription>
                </Alert>
              )}

              {allMessagesFailedDecryption &&
                !isUnauthorized &&
                currentRoom && (
                  <Alert
                    variant="destructive"
                    className="mx-auto my-4 max-w-2xl"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>Unable to Decrypt Messages</AlertTitle>
                    <AlertDescription className="space-y-3">
                      <p>
                        Unable to decrypt — you may not be authorized for this
                        room, or this message was encrypted before the
                        encryption upgrade.
                      </p>
                      <div className="flex gap-2 mt-3">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={handleReDeriveKey}
                          disabled={reDeriveVetkeyMutation.isPending}
                          data-ocid="chat.rederive_button"
                        >
                          {reDeriveVetkeyMutation.isPending ? (
                            <>
                              <div className="mr-2 h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                              Re-deriving...
                            </>
                          ) : (
                            <>
                              <RefreshCw className="mr-2 h-3 w-3" />
                              Re-derive Key
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => refetch()}
                          data-ocid="chat.retry_button"
                        >
                          <RefreshCw className="mr-2 h-3 w-3" />
                          Retry
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

              {hasDecryptionErrors &&
                !allMessagesFailedDecryption &&
                currentRoom && (
                  <Alert className="mx-auto my-4 max-w-2xl">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>
                      Some Messages Could Not Be Decrypted
                    </AlertTitle>
                    <AlertDescription className="space-y-2">
                      <p>
                        Unable to decrypt — you may not be authorized for this
                        room, or this message was encrypted before the
                        encryption upgrade.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleReDeriveKey}
                        disabled={reDeriveVetkeyMutation.isPending}
                        data-ocid="chat.rederive_partial_button"
                      >
                        {reDeriveVetkeyMutation.isPending ? (
                          <>
                            <div className="mr-2 h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                            Re-deriving...
                          </>
                        ) : (
                          <>
                            <RefreshCw className="mr-2 h-3 w-3" />
                            Re-derive Key
                          </>
                        )}
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

              {messages.length === 0 && !isLoading && (
                <div className="flex h-full items-center justify-center text-center px-4">
                  <div className="space-y-2" data-ocid="chat.empty_state">
                    <Key className="mx-auto h-10 w-10 text-muted-foreground/50 sm:h-12 sm:w-12" />
                    <p className="text-xs text-muted-foreground sm:text-sm">
                      No messages yet. Start the conversation!
                    </p>
                    <p className="text-xs text-muted-foreground/70">
                      Messages are encrypted using vetKD · identity binding +
                      session salt
                    </p>
                  </div>
                </div>
              )}

              {messages.length > 0 && (
                <div className="space-y-3 py-3 sm:space-y-4 sm:py-4">
                  {messages.map((msg, idx) => (
                    <MessageItem
                      key={`${msg.sender.toString()}-${msg.timestamp.toString()}-${idx}`}
                      message={msg}
                      isOwn={
                        msg.sender.toString() ===
                        identity?.getPrincipal().toString()
                      }
                    />
                  ))}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </>
          )}
        </ScrollArea>

        {messages.length > 0 && (
          <div className="absolute bottom-4 right-4 flex flex-col gap-2 z-10">
            {showScrollToBottom && (
              <Button
                size="icon"
                variant="secondary"
                className="h-10 w-10 rounded-full shadow-lg hover:shadow-xl transition-shadow"
                onClick={scrollToBottom}
                aria-label="Scroll to latest message"
                data-ocid="chat.scroll_bottom_button"
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
            )}
            {!isNearBottom && (
              <Button
                size="icon"
                variant="outline"
                className="h-10 w-10 rounded-full shadow-lg hover:shadow-xl transition-shadow"
                onClick={scrollToTop}
                aria-label="Scroll to oldest message"
                data-ocid="chat.scroll_top_button"
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="border-t border-border/40 bg-card/30 p-3 sm:p-4">
        <div className="flex gap-2">
          <Input
            ref={messageInputRef}
            type="text"
            inputMode="text"
            autoCorrect="on"
            autoCapitalize="sentences"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyPress}
            onPointerDown={(e) => {
              // Force focus on iOS Safari — prevents keyboard suppression
              const target = e.currentTarget;
              requestAnimationFrame(() => target.focus());
            }}
            placeholder={currentRoom ? "Type a message..." : "Loading room..."}
            disabled={
              sendMessageMutation.isPending || !currentRoom || isUnauthorized
            }
            className="flex-1 h-10 text-sm sm:h-11 sm:text-base"
            style={{ fontSize: "16px" }}
            data-ocid="chat.input"
          />
          <Button
            onClick={handleSend}
            disabled={
              !message.trim() ||
              sendMessageMutation.isPending ||
              !currentRoom ||
              isUnauthorized
            }
            size="icon"
            className="h-10 w-10 shrink-0 sm:h-11 sm:w-11"
            data-ocid="chat.send_button"
          >
            {sendMessageMutation.isPending ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </Button>
        </div>
        {currentRoom && !isUnauthorized && (
          <div className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Key className="h-3 w-3" />
            <span>
              {isVetKDFallbackActive
                ? "Cifrado local AES-256-GCM activo (modo alternativo)"
                : "Messages encrypted with vetKD · identity binding + session salt active"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function MessageItem({
  message,
  isOwn,
}: { message: DecryptedMessage; isOwn: boolean }) {
  const { data: senderProfile, isLoading: senderLoading } = useGetUserProfile(
    message.sender,
  );

  const getInitials = (name: string) =>
    name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);

  const formatTime = (timestamp: bigint) => {
    const date = new Date(Number(timestamp) / 1000000);
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  // Determine display name: loading placeholder → resolved name → truncated principal fallback
  const principalFallback = `${message.sender.toString().slice(0, 8)}…`;
  const senderName = senderLoading
    ? "..."
    : (senderProfile?.name ?? principalFallback);

  const avatarText = senderProfile
    ? getInitials(senderProfile.name)
    : senderLoading
      ? "…"
      : "?";

  return (
    <div className={`flex gap-2 sm:gap-3 ${isOwn ? "flex-row-reverse" : ""}`}>
      <Avatar className="h-7 w-7 shrink-0 sm:h-8 sm:w-8">
        <AvatarFallback className="bg-primary/10 text-xs text-primary">
          {avatarText}
        </AvatarFallback>
      </Avatar>
      <div
        className={`flex flex-col gap-1 max-w-[75%] sm:max-w-md ${isOwn ? "items-end" : ""}`}
      >
        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium truncate">{senderName}</span>
          <span className="text-muted-foreground shrink-0">
            {formatTime(message.timestamp)}
          </span>
        </div>
        <div
          className={`rounded-lg px-3 py-2 sm:px-4 ${
            message.decryptionError
              ? "bg-destructive/10 text-destructive border border-destructive/20"
              : isOwn
                ? "bg-primary text-primary-foreground"
                : "bg-accent text-accent-foreground"
          }`}
        >
          <p className="break-words text-sm leading-relaxed sm:text-base">
            {message.content}
          </p>
          {message.decryptionError && (
            <p className="mt-1 text-xs opacity-70">
              {message.decryptionError.includes("previous cipher") ||
              message.decryptionError.includes("old cipher")
                ? "Message encrypted with previous cipher — no longer decryptable after the security upgrade."
                : "Unable to decrypt — you may not be authorized for this room, or this message was encrypted before the encryption upgrade."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
