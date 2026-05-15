import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { NotificationType } from "../backend";
import ChatView from "../components/ChatView";
import EmptyState from "../components/EmptyState";
import Header from "../components/Header";
import NotificationPanel from "../components/NotificationPanel";
import NotificationPermissionPrompt from "../components/NotificationPermissionPrompt";
import Sidebar from "../components/Sidebar";
import {
  useGetCallerUserProfile,
  useGetUserChatRooms,
  useGetUserNotifications,
  useRegisterPushSubscription,
} from "../hooks/useQueries";
import {
  isAndroid,
  isPushNotificationSupported,
  registerServiceWorker,
  requestNotificationPermission,
  serializePushSubscription,
  subscribeToPushNotifications,
} from "../lib/pushNotifications";

export type ConversationType = "room" | "direct";

export interface ActiveConversation {
  type: ConversationType;
  id: string;
  name: string;
}

/**
 * Extended NotificationOptions with vibrate support for Android
 */
interface ExtendedNotificationOptions extends NotificationOptions {
  vibrate?: number[];
}

export default function Dashboard() {
  const [activeConversation, setActiveConversation] =
    useState<ActiveConversation | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermission>("default");
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  const [showDeniedBanner, setShowDeniedBanner] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [serviceWorkerRegistration, setServiceWorkerRegistration] =
    useState<ServiceWorkerRegistration | null>(null);
  const [isPushSubscribed, setIsPushSubscribed] = useState(false);

  const { data: userProfile, isFetched: profileFetched } =
    useGetCallerUserProfile();
  // Room-level queries are gated inside the hooks on profile existence —
  // they will not fire while the user is still a guest (no profile yet).
  const { data: _chatRooms = [] } = useGetUserChatRooms();
  const { data: notifications = [] } = useGetUserNotifications();
  const registerPushSubscription = useRegisterPushSubscription();
  const previousNotificationsRef = useRef<typeof notifications>([]);

  // Initialize service worker on mount
  useEffect(() => {
    const initializeServiceWorker = async () => {
      if (!isPushNotificationSupported()) {
        console.log("Push notifications not supported on this device");
        return;
      }

      try {
        const registration = await registerServiceWorker();
        if (registration) {
          setServiceWorkerRegistration(registration);
          console.log("Service Worker initialized successfully");
        }
      } catch (error) {
        console.error("Failed to initialize service worker:", error);
      }
    };

    initializeServiceWorker();
  }, []);

  /**
   * Request notification permission immediately after login is confirmed.
   * We detect "login confirmed" by: profile fetch completed AND a profile exists.
   * A sessionStorage flag prevents showing the prompt more than once per session.
   */
  useEffect(() => {
    if (!profileFetched || !userProfile) return;
    if (!("Notification" in window)) return;

    const currentPermission = Notification.permission;
    setNotificationPermission(currentPermission);

    if (currentPermission === "denied") {
      // Already denied — show the in-app guidance banner
      setShowDeniedBanner(true);
      return;
    }

    if (currentPermission === "granted") {
      return; // already granted — push subscription is handled separately
    }

    // permission === "default": prompt once per session
    const alreadyPrompted = sessionStorage.getItem("notifPromptShown");
    if (alreadyPrompted) return;

    sessionStorage.setItem("notifPromptShown", "1");
    setShowPermissionPrompt(true);
  }, [profileFetched, userProfile]);

  // Handle new notifications
  useEffect(() => {
    if (previousNotificationsRef.current.length === 0) {
      previousNotificationsRef.current = notifications;
      return;
    }

    const newNotifications = notifications.filter(
      (n) => !previousNotificationsRef.current.some((prev) => prev.id === n.id),
    );

    for (const notification of newNotifications) {
      const isActiveConversation =
        notification.notificationType === NotificationType.newMessage &&
        activeConversation?.id &&
        notification.message.includes(activeConversation.id);

      if (!isActiveConversation) {
        toast.info(notification.message, { duration: 4000 });

        if (notificationPermission === "granted" && serviceWorkerRegistration) {
          if (isPushSubscribed) {
            console.log("Push notification will be handled by service worker");
          } else if ("Notification" in window) {
            const options: ExtendedNotificationOptions = {
              body: notification.message,
              icon: "/assets/generated/app-logo-transparent.dim_200x200.png",
              badge: "/assets/generated/app-logo-transparent.dim_200x200.png",
              tag: notification.id,
            };

            if (isAndroid()) {
              options.vibrate = [200, 100, 200];
            }

            new Notification("SecureChat", options);
          }
        }
      }
    }

    previousNotificationsRef.current = notifications;
  }, [
    notifications,
    activeConversation,
    notificationPermission,
    serviceWorkerRegistration,
    isPushSubscribed,
  ]);

  const handleRequestNotificationPermission = async () => {
    try {
      const permission = await requestNotificationPermission();
      setNotificationPermission(permission);
      setShowPermissionPrompt(false);

      if (permission === "granted") {
        toast.success("Notifications enabled!");
        if (serviceWorkerRegistration) {
          await handleSubscribeToPush();
        }
      } else if (permission === "denied") {
        setShowDeniedBanner(true);
      }
    } catch (error) {
      console.error("Error requesting notification permission:", error);
      toast.error("Failed to request notification permission");
    }
  };

  const handleSubscribeToPush = async () => {
    if (!serviceWorkerRegistration) {
      console.error("Service worker not registered");
      return;
    }

    try {
      const subscription = await subscribeToPushNotifications(
        serviceWorkerRegistration,
      );

      if (subscription) {
        const serializedSubscription = serializePushSubscription(subscription);

        await registerPushSubscription.mutateAsync({
          endpoint: serializedSubscription.endpoint,
          p256dh: serializedSubscription.keys.p256dh,
          auth: serializedSubscription.keys.auth,
          userAgent: navigator.userAgent,
          platform: isAndroid() ? "Android" : "Web",
        });

        setIsPushSubscribed(true);
        console.log("Successfully subscribed to push notifications");
      }
    } catch (error) {
      console.error("Failed to subscribe to push notifications:", error);
    }
  };

  const handleDismissPrompt = () => {
    setShowPermissionPrompt(false);
  };

  const handleConversationSelect = (
    conversation: ActiveConversation | null,
  ) => {
    setActiveConversation(conversation);
    setSidebarOpen(false);
  };

  return (
    <div className="flex h-screen flex-col bg-background">
      <Header
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        onNotificationsClick={() => setNotificationsOpen(true)}
      />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          activeConversation={activeConversation}
          setActiveConversation={handleConversationSelect}
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
        />
        <main className="flex flex-1 flex-col">
          {/* Notification denied banner */}
          {showDeniedBanner && (
            <div
              className="flex items-center justify-between gap-3 bg-muted/60 border-b border-border/40 px-4 py-2 text-xs text-muted-foreground"
              role="alert"
              data-ocid="dashboard.notification_denied_banner"
            >
              <span>
                🔔 Notifications are blocked. To enable them, open your browser
                settings and allow notifications for this site.
              </span>
              <button
                type="button"
                onClick={() => setShowDeniedBanner(false)}
                className="shrink-0 rounded px-2 py-1 hover:bg-muted transition-colors"
                aria-label="Dismiss notification banner"
                data-ocid="dashboard.dismiss_banner_button"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeConversation ? (
            <ChatView conversation={activeConversation} />
          ) : (
            <EmptyState />
          )}
        </main>
      </div>

      {notificationsOpen && (
        <NotificationPanel
          notifications={notifications}
          onClose={() => setNotificationsOpen(false)}
        />
      )}

      {showPermissionPrompt && (
        <NotificationPermissionPrompt
          onAllow={handleRequestNotificationPermission}
          onDismiss={handleDismissPrompt}
          isAndroid={isAndroid()}
        />
      )}
    </div>
  );
}
