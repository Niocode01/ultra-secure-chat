import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { toast } from "sonner";
import { useSaveCallerUserProfile } from "../hooks/useQueries";

export default function ProfileSetupModal() {
  const [name, setName] = useState("");
  const saveProfileMutation = useSaveCallerUserProfile();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Please enter your name");
      return;
    }

    try {
      await saveProfileMutation.mutateAsync({ name: name.trim() });
      toast.success("Profile created successfully!");
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : "Failed to create profile";
      toast.error(msg);
    }
  };

  return (
    <Dialog open={true}>
      <DialogContent
        className="w-[calc(100%-2rem)] max-w-md mx-auto sm:w-full"
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle className="text-lg sm:text-xl">
            Welcome to SecureChat
          </DialogTitle>
          <DialogDescription className="text-sm">
            Please enter your name to complete your profile setup.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name" className="text-sm">
              Your Name
            </Label>
            <Input
              id="name"
              type="text"
              inputMode="text"
              autoCorrect="on"
              autoCapitalize="words"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your name"
              disabled={saveProfileMutation.isPending}
              autoFocus
              className="h-11 text-base"
              style={{ fontSize: "16px" }}
            />
          </div>
          <Button
            type="submit"
            className="w-full h-11 text-base"
            disabled={!name.trim() || saveProfileMutation.isPending}
          >
            {saveProfileMutation.isPending ? (
              <>
                <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                Creating Profile...
              </>
            ) : (
              "Continue"
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
