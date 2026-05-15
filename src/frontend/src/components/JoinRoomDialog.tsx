import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useJoinChatRoom } from "../hooks/useQueries";

interface JoinRoomDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function JoinRoomDialog({
  open,
  onOpenChange,
}: JoinRoomDialogProps) {
  const [roomId, setRoomId] = useState("");
  const [derivationPath, setDerivationPath] = useState("");
  const joinRoomMutation = useJoinChatRoom();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId.trim() || !derivationPath.trim()) {
      toast.error("Please fill in all fields");
      return;
    }

    try {
      await joinRoomMutation.mutateAsync({
        roomId: roomId.trim(),
        derivationPath: derivationPath.trim(),
      });
      toast.success(
        "Successfully joined the room! Your encryption key will be derived securely on first message load.",
      );
      setRoomId("");
      setDerivationPath("");
      onOpenChange(false);
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Failed to join chat room";
      toast.error(msg);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md mx-auto sm:w-full">
        <DialogHeader>
          <DialogTitle className="text-lg sm:text-xl">
            Join Chat Room
          </DialogTitle>
          <DialogDescription className="text-sm">
            Enter the room name and derivation path to join an existing
            encrypted chat room.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Alert>
            <ShieldCheck className="h-4 w-4" />
            <AlertDescription className="text-xs">
              This room uses real Internet Computer vetKD encryption. Only
              authorized members can decrypt messages — enforced by the IC
              system. You must be invited by the room creator to gain access.
            </AlertDescription>
          </Alert>

          <div className="space-y-2">
            <Label htmlFor="joinRoomId" className="text-sm">
              Room Name
            </Label>
            <Input
              id="joinRoomId"
              type="text"
              inputMode="text"
              autoCorrect="off"
              autoCapitalize="none"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="e.g., team-alpha"
              disabled={joinRoomMutation.isPending}
              className="h-11 text-base"
              style={{ fontSize: "16px" }}
              data-ocid="join_room.room_id_input"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="joinDerivationPath" className="text-sm">
              Room Key Path
            </Label>
            <Input
              id="joinDerivationPath"
              type="text"
              inputMode="text"
              autoCorrect="off"
              autoCapitalize="none"
              value={derivationPath}
              onChange={(e) => setDerivationPath(e.target.value)}
              placeholder="Enter the derivation path from the room creator"
              disabled={joinRoomMutation.isPending}
              className="h-11 text-xs font-mono"
              style={{ fontSize: "16px" }}
              data-ocid="join_room.derivation_path_input"
            />
            <p className="text-xs text-muted-foreground">
              Ask the room creator for the room key path and to add you as a
              participant. Both are required to access the room's encryption.
            </p>
          </div>

          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={joinRoomMutation.isPending}
              className="w-full h-11 sm:w-auto"
              data-ocid="join_room.cancel_button"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                !roomId.trim() ||
                !derivationPath.trim() ||
                joinRoomMutation.isPending
              }
              className="w-full h-11 sm:w-auto"
              data-ocid="join_room.submit_button"
            >
              {joinRoomMutation.isPending ? (
                <>
                  <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                  Joining...
                </>
              ) : (
                "Join Room"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
