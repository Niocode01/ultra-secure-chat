import { Button } from "@/components/ui/button";
import { Lock, MessageSquare, Shield } from "lucide-react";
import { useInternetIdentity } from "../hooks/useInternetIdentity";

export default function LoginPage() {
  const { login, loginStatus } = useInternetIdentity();

  const isLoggingIn = loginStatus === "logging-in";

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-background via-background to-accent/5">
      <header className="border-b border-border/40 backdrop-blur-sm">
        <div className="container mx-auto flex h-14 items-center justify-between px-4 sm:h-16">
          <div className="flex items-center gap-2">
            <img
              src="/assets/generated/app-logo-transparent.dim_200x200.png"
              alt="SecureChat Logo"
              className="h-5 w-5 sm:h-6 sm:w-6 object-contain"
            />
            <span className="text-lg font-bold sm:text-xl">SecureChat</span>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md space-y-6 sm:space-y-8">
          <div className="space-y-3 text-center sm:space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 sm:h-20 sm:w-20">
              <img
                src="/assets/generated/app-logo-transparent.dim_200x200.png"
                alt="SecureChat Logo"
                className="h-10 w-10 sm:h-12 sm:w-12 object-contain"
              />
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Ultra Secure Chat
            </h1>
            <p className="text-base text-muted-foreground sm:text-lg">
              End-to-end encrypted messaging with vetkey-protected rooms
            </p>
          </div>

          <div className="space-y-5 rounded-lg border border-border/50 bg-card/50 p-6 backdrop-blur-sm sm:space-y-6 sm:p-8">
            <div className="space-y-3.5 sm:space-y-4">
              <div className="flex items-start gap-3 text-left">
                <MessageSquare className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold sm:text-base">
                    Private Chat Rooms
                  </h3>
                  <p className="text-xs text-muted-foreground sm:text-sm">
                    Create secure rooms with vetkey access control
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 text-left">
                <Lock className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold sm:text-base">
                    End-to-End Encryption
                  </h3>
                  <p className="text-xs text-muted-foreground sm:text-sm">
                    All messages are encrypted before storage
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 text-left">
                <Shield className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary" />
                <div>
                  <h3 className="text-sm font-semibold sm:text-base">
                    Internet Identity
                  </h3>
                  <p className="text-xs text-muted-foreground sm:text-sm">
                    Secure authentication without passwords
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <Button
                onClick={login}
                disabled={isLoggingIn}
                size="lg"
                className="w-full h-11 text-base sm:h-12"
              >
                {isLoggingIn ? (
                  <>
                    <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                    Connecting...
                  </>
                ) : (
                  "Login with Internet Identity"
                )}
              </Button>

              <div className="rounded-md bg-muted/50 p-4 text-left">
                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Powered by real Internet Computer vetKD — your encryption keys
                  are never stored or transmitted. Only you and authorized room
                  members can decrypt messages, enforced by the Internet
                  Computer distributed key system.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-border/40 py-4 sm:py-6">
        <div className="container mx-auto px-4 text-center text-xs text-muted-foreground sm:text-sm">
          © 2025. Built with <span className="text-primary">♥</span> using{" "}
          <a
            href="https://caffeine.ai"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-foreground hover:text-primary transition-colors"
          >
            caffeine.ai
          </a>
        </div>
      </footer>
    </div>
  );
}
