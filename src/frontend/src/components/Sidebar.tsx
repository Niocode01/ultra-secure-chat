import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Hash, Plus, Users } from "lucide-react";
import { useState } from "react";
import { NotificationType } from "../backend";
import {
  useGetUserChatRooms,
  useGetUserNotifications,
} from "../hooks/useQueries";
import type { ActiveConversation } from "../pages/Dashboard";
import CreateRoomDialog from "./CreateRoomDialog";
import JoinRoomDialog from "./JoinRoomDialog";

interface SidebarProps {
  activeConversation: ActiveConversation | null;
  setActiveConversation: (conversation: ActiveConversation | null) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}

export default function Sidebar({
  activeConversation,
  setActiveConversation,
  sidebarOpen,
  setSidebarOpen,
}: SidebarProps) {
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const { data: chatRooms = [] } = useGetUserChatRooms();
  const { data: notifications = [] } = useGetUserNotifications();

  // Calculate unread counts per room
  const getUnreadCountForRoom = (roomId: string) => {
    return notifications.filter(
      (n) =>
        !n.read &&
        n.notificationType === NotificationType.newMessage &&
        n.message.includes(roomId),
    ).length;
  };

  const SidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="border-b border-border/40 p-3 sm:p-4">
        <h2 className="mb-3 text-xs font-semibold text-muted-foreground sm:text-sm">
          CHAT ROOMS
        </h2>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1 h-9 text-xs sm:text-sm"
            onClick={() => setCreateDialogOpen(true)}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5 sm:mr-2 sm:h-4 sm:w-4" />
            Create
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1 h-9 text-xs sm:text-sm"
            onClick={() => setJoinDialogOpen(true)}
          >
            <Users className="mr-1.5 h-3.5 w-3.5 sm:mr-2 sm:h-4 sm:w-4" />
            Join
          </Button>
        </div>
      </div>

      <ScrollArea className="flex-1">
        <div className="space-y-1 p-2">
          {chatRooms.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-muted-foreground sm:text-sm">
              No chat rooms yet. Create or join one to get started.
            </div>
          ) : (
            chatRooms.map((room) => {
              const unreadCount = getUnreadCountForRoom(room.id);
              const isActive = activeConversation?.id === room.id;

              return (
                <button
                  type="button"
                  key={room.id}
                  onClick={() =>
                    setActiveConversation({
                      type: "room",
                      id: room.id,
                      name: room.id,
                    })
                  }
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-3 text-left transition-colors sm:gap-3 sm:py-2.5 ${
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "hover:bg-accent/50 active:bg-accent"
                  }`}
                >
                  <Hash className="h-5 w-5 flex-shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <div className="truncate text-sm font-medium sm:text-base">
                        {room.id}
                      </div>
                      {unreadCount > 0 && !isActive && (
                        <Badge
                          variant="destructive"
                          className="h-5 min-w-5 rounded-full px-1.5 text-xs"
                        >
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {room.participants.length} participant
                      {room.participants.length !== 1 ? "s" : ""}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-80 flex-col border-r border-border/40 bg-card/30">
        <SidebarContent />
      </aside>

      {/* Mobile Sidebar Sheet */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="w-[280px] p-0 sm:w-[320px]">
          <SidebarContent />
        </SheetContent>
      </Sheet>

      {/* Dialogs - rendered once outside of SidebarContent to prevent duplicate rendering */}
      <CreateRoomDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
      />
      <JoinRoomDialog open={joinDialogOpen} onOpenChange={setJoinDialogOpen} />
    </>
  );
}
