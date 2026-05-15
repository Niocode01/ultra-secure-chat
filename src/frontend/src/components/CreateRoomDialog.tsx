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
import { Copy, RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useCreateChatRoom } from "../hooks/useQueries";
import { generateDerivationPath } from "../lib/vetkd";

interface CreateRoomDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function CreateRoomDialog({
  open,
  onOpenChange,
}: CreateRoomDialogProps) {
  const [roomId, setRoomId] = useState("");
  const [derivationPath, setDerivationPath] = useState("");
  const createRoomMutation = useCreateChatRoom();

  const generatePath = () => {
    setDerivationPath(generateDerivationPath());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId.trim() || !derivationPath.trim()) {
      toast.error("Please fill in all fields");
      return;
    }

    try {
      await createRoomMutation.mutateAsync({
        roomId: roomId.trim(),
        derivationPath: derivationPath.trim(),
      });
      toast.success(
        "Chat room created! Share the derivation path securely with participants.",
      );
      setRoomId("");
      setDerivationPath("");
      onOpenChange(false);
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Failed to create chat room";
      toast.error(msg);
    }
  };

  const copyPath = () => {
    navigator.clipboard.writeText(derivationPath);
    toast.success("Derivation path copied to clipboard");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md mx-auto sm:w-full">
        <DialogHeader>
          <DialogTitle className="text-lg sm:text-xl">
            Create Chat Room
          </DialogTitle>
          <DialogDescription className="text-sm">
            Create a new secure chat room with real Internet Computer vetKD
            encryption.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Alert>
            <ShieldCheck className="h-4 w-4" />
            <AlertDescription className="text-xs">
              This room uses real Internet Computer vetKD encryption. Only
              members you explicitly invite can decrypt messages — enforced by
              the IC system, not just by your app.
            </AlertDescription>
          </Alert>

          <div className="space-y-2">
            <Label htmlFor="roomId" className="text-sm">
              Room Name
            </Label>
            <Input
              id="roomId"
              type="text"
              inputMode="text"
              autoCorrect="off"
              autoCapitalize="none"
              value={roomId}
              onChange={(e) => setRoomId(e.target.value)}
              placeholder="e.g., team-alpha"
              disabled={createRoomMutation.isPending}
              className="h-11 text-base"
              style={{ fontSize: "16px" }}
              data-ocid="create_room.room_id_input"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="derivationPath" className="text-sm">
              Room Key Path
            </Label>
            <div className="flex gap-2">
              <Input
                id="derivationPath"
                type="text"
                inputMode="text"
                autoCorrect="off"
                autoCapitalize="none"
                value={derivationPath}
                onChange={(e) => setDerivationPath(e.target.value)}
                placeholder="Generate or enter a derivation path"
                disabled={createRoomMutation.isPending}
                className="flex-1 h-11 text-xs font-mono"
                style={{ fontSize: "16px" }}
                data-ocid="create_room.derivation_path_input"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={generatePath}
                disabled={createRoomMutation.isPending}
                className="h-11 w-11 shrink-0"
                aria-label="Generate random derivation path"
                data-ocid="create_room.generate_path_button"
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
              {derivationPath && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={copyPath}
                  disabled={createRoomMutation.isPending}
                  className="h-11 w-11 shrink-0"
                  aria-label="Copy derivation path"
                  data-ocid="create_room.copy_path_button"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              This path identifies the room's encryption key in the IC system.
              Share it securely with participants you want to authorize — they
              also need to be added to the room.
            </p>
          </div>

          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createRoomMutation.isPending}
              className="w-full h-11 sm:w-auto"
              data-ocid="create_room.cancel_button"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                !roomId.trim() ||
                !derivationPath.trim() ||
                createRoomMutation.isPending
              }
              className="w-full h-11 sm:w-auto"
              data-ocid="create_room.submit_button"
            >
              {createRoomMutation.isPending ? (
                <>
                  <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                  Creating...
                </>
              ) : (
                "Create Room"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
