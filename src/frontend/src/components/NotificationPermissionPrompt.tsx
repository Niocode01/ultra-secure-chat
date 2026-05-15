import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Bell, Smartphone, X } from "lucide-react";

interface NotificationPermissionPromptProps {
  onAllow: () => void;
  onDismiss: () => void;
  isAndroid?: boolean;
}

export default function NotificationPermissionPrompt({
  onAllow,
  onDismiss,
  isAndroid = false,
}: NotificationPermissionPromptProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-4">
      <div
        className="fixed inset-0 bg-background/80 backdrop-blur-sm"
        onClick={onDismiss}
        onKeyDown={(e) => e.key === "Escape" && onDismiss()}
        role="button"
        tabIndex={-1}
        aria-label="Dismiss"
      />
      <Card className="relative z-10 w-full max-w-md shadow-lg">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 sm:h-10 sm:w-10">
                {isAndroid ? (
                  <Smartphone className="h-4 w-4 text-primary sm:h-5 sm:w-5" />
                ) : (
                  <Bell className="h-4 w-4 text-primary sm:h-5 sm:w-5" />
                )}
              </div>
              <div>
                <CardTitle className="text-base sm:text-lg">
                  {isAndroid
                    ? "Enable Android Notifications"
                    : "Enable Notifications"}
                </CardTitle>
                <CardDescription className="mt-1 text-xs sm:text-sm">
                  Stay updated with new messages
                </CardDescription>
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={onDismiss}
              className="h-8 w-8 flex-shrink-0"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pb-3">
          <p className="text-xs text-muted-foreground sm:text-sm">
            {isAndroid ? (
              <>
                Get notified when you receive new messages in chat rooms and
                direct conversations, even when the app is in the background or
                closed. Android push notifications will include vibration
                patterns and message grouping.
              </>
            ) : (
              <>
                Get notified when you receive new messages in chat rooms and
                direct conversations, even when the app is in the background.
              </>
            )}
          </p>
          {isAndroid && (
            <div className="mt-3 rounded-md bg-muted p-2">
              <p className="text-xs text-muted-foreground">
                <strong>Note:</strong> If you deny permission, you can enable it
                later in your browser settings under Site Settings →
                Notifications.
              </p>
            </div>
          )}
        </CardContent>
        <CardFooter className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            onClick={onDismiss}
            className="w-full h-11 sm:w-auto"
          >
            Not Now
          </Button>
          <Button onClick={onAllow} className="w-full h-11 sm:w-auto">
            Allow Notifications
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
