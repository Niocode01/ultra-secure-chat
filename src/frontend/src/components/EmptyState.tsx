import { MessageSquare } from "lucide-react";

export default function EmptyState() {
  return (
    <div className="flex h-full items-center justify-center px-4">
      <div className="text-center space-y-3 sm:space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 sm:h-16 sm:w-16">
          <MessageSquare className="h-7 w-7 text-primary sm:h-8 sm:w-8" />
        </div>
        <div className="space-y-1.5 sm:space-y-2">
          <h3 className="text-lg font-semibold sm:text-xl">
            No conversation selected
          </h3>
          <p className="text-xs text-muted-foreground sm:text-sm max-w-xs mx-auto">
            Choose a chat room from the sidebar to start messaging
          </p>
        </div>
      </div>
    </div>
  );
}
