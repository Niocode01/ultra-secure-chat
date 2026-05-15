/**
 * Push Notification utilities for Android and browser support
 * Handles service worker registration, subscription management, and notification permissions
 */

// VAPID public key - In production, this should come from environment variables
// For now, using a placeholder that should be replaced with actual VAPID keys
const VAPID_PUBLIC_KEY =
  "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

/**
 * Convert base64 string to Uint8Array for VAPID key
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/\-/g, "+")
    .replace(/_/g, "/");

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Check if push notifications are supported
 */
export function isPushNotificationSupported(): boolean {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/**
 * Check if this is an Android device
 */
export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}

/**
 * Get current notification permission status
 */
export function getNotificationPermission(): NotificationPermission {
  if (!("Notification" in window)) {
    return "denied";
  }
  return Notification.permission;
}

/**
 * Request notification permission from the user
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!("Notification" in window)) {
    throw new Error("Notifications not supported");
  }

  const permission = await Notification.requestPermission();
  return permission;
}

/**
 * Register service worker for push notifications
 */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) {
    console.warn("Service Workers not supported");
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
    });

    console.log("Service Worker registered successfully:", registration);

    // Wait for the service worker to be ready
    await navigator.serviceWorker.ready;

    return registration;
  } catch (error) {
    console.error("Service Worker registration failed:", error);
    throw error;
  }
}

/**
 * Subscribe to push notifications
 */
export async function subscribeToPushNotifications(
  registration: ServiceWorkerRegistration,
): Promise<PushSubscription | null> {
  try {
    // Check if already subscribed
    let subscription = await registration.pushManager.getSubscription();

    if (subscription) {
      console.log("Already subscribed to push notifications");
      return subscription;
    }

    // Subscribe to push notifications
    const applicationServerKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);

    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
    });

    console.log("Push notification subscription successful:", subscription);
    return subscription;
  } catch (error) {
    console.error("Failed to subscribe to push notifications:", error);
    throw error;
  }
}

/**
 * Unsubscribe from push notifications
 */
export async function unsubscribeFromPushNotifications(
  registration: ServiceWorkerRegistration,
): Promise<boolean> {
  try {
    const subscription = await registration.pushManager.getSubscription();

    if (!subscription) {
      console.log("No active subscription to unsubscribe from");
      return true;
    }

    const successful = await subscription.unsubscribe();
    console.log("Unsubscribed from push notifications:", successful);
    return successful;
  } catch (error) {
    console.error("Failed to unsubscribe from push notifications:", error);
    throw error;
  }
}

/**
 * Get current push subscription
 */
export async function getPushSubscription(
  registration: ServiceWorkerRegistration,
): Promise<PushSubscription | null> {
  try {
    const subscription = await registration.pushManager.getSubscription();
    return subscription;
  } catch (error) {
    console.error("Failed to get push subscription:", error);
    return null;
  }
}

/**
 * Convert PushSubscription to a format suitable for backend storage
 */
export function serializePushSubscription(subscription: PushSubscription): {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
} {
  const keys = subscription.toJSON().keys;

  return {
    endpoint: subscription.endpoint,
    keys: {
      p256dh: keys?.p256dh || "",
      auth: keys?.auth || "",
    },
  };
}

/**
 * Extended NotificationOptions with vibrate support for Android
 */
interface ExtendedNotificationOptions extends NotificationOptions {
  vibrate?: number[];
}

/**
 * Show a test notification (for testing purposes)
 */
export async function showTestNotification(
  registration: ServiceWorkerRegistration,
  title = "Test Notification",
  body = "This is a test notification",
): Promise<void> {
  try {
    const options: ExtendedNotificationOptions = {
      body,
      icon: "/assets/generated/app-logo-transparent.dim_200x200.png",
      badge: "/assets/generated/app-logo-transparent.dim_200x200.png",
      tag: "test-notification",
    };

    // Add vibrate for Android devices
    if (isAndroid()) {
      options.vibrate = [200, 100, 200];
    }

    await registration.showNotification(title, options);
  } catch (error) {
    console.error("Failed to show test notification:", error);
    throw error;
  }
}
