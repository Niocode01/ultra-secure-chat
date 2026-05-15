import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Bell, X } from "lucide-react";
import type { Notification } from "../backend";

interface NotificationPanelProps {
  notifications: Notification[];
  onClose: () => void;
}

export default function NotificationPanel({
  notifications,
  onClose,
}: NotificationPanelProps) {
  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
        role="presentation"
        aria-hidden="true"
      />

      {/* Panel */}
      <dialog
        open
        className="fixed right-0 top-0 z-50 m-0 flex h-full w-full max-w-sm flex-col border-l border-border bg-card p-0 shadow-xl"
        aria-label="Notifications"
        data-ocid="notifications.panel"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" />
            <span className="font-semibold">Notifications</span>
            {notifications.length > 0 && (
              <Badge variant="secondary" className="text-xs">
                {notifications.length}
              </Badge>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close notifications"
            data-ocid="notifications.close_button"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* List */}
        <ScrollArea className="flex-1">
          {notifications.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center gap-2 py-16 text-center text-muted-foreground"
              data-ocid="notifications.empty_state"
            >
              <Bell className="h-8 w-8 opacity-30" />
              <p className="text-sm">No notifications yet</p>
            </div>
          ) : (
            <ul
              className="divide-y divide-border/40"
              data-ocid="notifications.list"
            >
              {notifications.map((n, idx) => (
                <li
                  key={n.id}
                  className="flex flex-col gap-1 px-4 py-3 hover:bg-muted/40 transition-colors"
                  data-ocid={`notifications.item.${idx + 1}`}
                >
                  <p className="text-sm leading-snug">{n.message}</p>
                  <span className="text-xs text-muted-foreground">
                    {new Date(Number(n.timestamp) / 1_000_000).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>
      </dialog>
    </>
  );
}
