import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
export type Time = bigint;
export interface PushSubscription {
    endpoint: string;
    owner?: Principal;
    keys: {
        auth: string;
        p256dh: string;
    };
    createdAt: Time;
    platform: string;
    userAgent: string;
}
export interface Notification {
    id: string;
    notificationType: NotificationType;
    read: boolean;
    user: Principal;
    message: string;
    timestamp: Time;
}
export type AppError = {
    __kind__: "rateLimitExceeded";
    rateLimitExceeded: null;
} | {
    __kind__: "invalidInput";
    invalidInput: string;
} | {
    __kind__: "notFound";
    notFound: null;
} | {
    __kind__: "vetKDUnavailable";
    vetKDUnavailable: string;
} | {
    __kind__: "messageTooLarge";
    messageTooLarge: null;
} | {
    __kind__: "unauthorized";
    unauthorized: null;
} | {
    __kind__: "alreadyInitialized";
    alreadyInitialized: null;
};
export interface EncryptedMessage {
    content: string;
    sender: Principal;
    timestamp: Time;
}
export interface ChatRoom {
    id: string;
    creator: Principal;
    participants: Array<Principal>;
    vetkeyDerivationPath: string;
    sessionSalt: Uint8Array;
    createdAt: Time;
}
export interface UserProfile {
    name: string;
}
export enum NotificationType {
    newDirectMessage = "newDirectMessage",
    newMessage = "newMessage"
}
export enum UserRole {
    admin = "admin",
    user = "user",
    guest = "guest"
}
export interface backendInterface {
    assignCallerUserRole(user: Principal, role: UserRole): Promise<void>;
    createChatRoom(roomId: string, vetkeyDerivationPath: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    deleteMessage(roomId: string, messageIndex: bigint): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    deleteRoom(roomId: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getCallerUserProfile(): Promise<{
        __kind__: "ok";
        ok: UserProfile | null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getCallerUserRole(): Promise<UserRole>;
    getDirectMessages(conversationId: string): Promise<{
        __kind__: "ok";
        ok: Array<EncryptedMessage>;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getEncryptedDMVetKey(otherPrincipal: Principal, transportPublicKey: Uint8Array): Promise<{
        __kind__: "ok";
        ok: Uint8Array;
    } | {
        __kind__: "err";
        err: string;
    }>;
    getEncryptedVetKey(roomId: string, transportPublicKey: Uint8Array): Promise<{
        __kind__: "ok";
        ok: Uint8Array;
    } | {
        __kind__: "err";
        err: string;
    }>;
    getRoomMessages(roomId: string): Promise<{
        __kind__: "ok";
        ok: Array<EncryptedMessage>;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getRoomSessionSalt(roomId: string): Promise<{
        __kind__: "ok";
        ok: Uint8Array;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getUnreadNotificationCount(): Promise<{
        __kind__: "ok";
        ok: bigint;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getUserChatRooms(): Promise<{
        __kind__: "ok";
        ok: Array<ChatRoom>;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getUserNotifications(): Promise<{
        __kind__: "ok";
        ok: Array<Notification>;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getUserProfile(user: Principal): Promise<{
        __kind__: "ok";
        ok: UserProfile | null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getUserPushSubscriptions(): Promise<{
        __kind__: "ok";
        ok: Array<PushSubscription>;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    getVetKDPublicKey(): Promise<{
        __kind__: "ok";
        ok: Uint8Array;
    } | {
        __kind__: "err";
        err: string;
    }>;
    isCallerAdmin(): Promise<boolean>;
    joinChatRoom(roomId: string, vetkeyDerivationPath: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    markNotificationAsRead(notificationId: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    registerPushSubscription(endpoint: string, p256dh: string, auth: string, userAgent: string, platform: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    removePushSubscription(endpoint: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    rotateRoomSessionSalt(roomId: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    saveCallerUserProfile(profile: UserProfile): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    sendDirectMessage(recipient: Principal, encryptedContent: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    sendMessageToRoom(roomId: string, encryptedContent: string): Promise<{
        __kind__: "ok";
        ok: null;
    } | {
        __kind__: "err";
        err: AppError;
    }>;
    verifyRoomAccess(roomId: string): Promise<boolean>;
}
