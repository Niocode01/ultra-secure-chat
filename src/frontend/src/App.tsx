import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { AlertCircle, RefreshCw } from "lucide-react";
import { ThemeProvider } from "next-themes";
import { useEffect, useState } from "react";
import ProfileSetupModal from "./components/ProfileSetupModal";
import { useInternetIdentity } from "./hooks/useInternetIdentity";
import { useGetCallerUserProfile } from "./hooks/useQueries";
import Dashboard from "./pages/Dashboard";
import LoginPage from "./pages/LoginPage";

export default function App() {
  const { identity, isInitializing, clear } = useInternetIdentity();
  const {
    data: userProfile,
    isLoading: profileLoading,
    isFetched,
    error,
  } = useGetCallerUserProfile();
  const [loadingTimeout, setLoadingTimeout] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const isAuthenticated = !!identity;
  const showProfileSetup =
    isAuthenticated && !profileLoading && isFetched && userProfile === null;

  // Add timeout to prevent infinite loading with progressive timeout
  useEffect(() => {
    if (isAuthenticated && profileLoading && !isFetched) {
      // Progressive timeout: 15 seconds for first attempt, 10 seconds for retries
      const timeoutDuration = retryCount === 0 ? 15000 : 10000;

      const timer = setTimeout(() => {
        console.error("Profile loading timeout after", timeoutDuration, "ms");
        setLoadingTimeout(true);
      }, timeoutDuration);

      return () => clearTimeout(timer);
    }
    setLoadingTimeout(false);
  }, [isAuthenticated, profileLoading, isFetched, retryCount]);

  // Handle retry logic
  const handleRetry = () => {
    setLoadingTimeout(false);
    setRetryCount((prev) => prev + 1);
    window.location.reload();
  };

  // Handle logout and clear
  const handleLogout = async () => {
    try {
      await clear();
      setLoadingTimeout(false);
      setRetryCount(0);
      window.location.reload();
    } catch (error) {
      console.error("Logout error:", error);
      window.location.reload();
    }
  };

  // Show error state if loading times out or there's a genuine (non-auth) profile error.
  // Room-level #unauthorized errors are intentionally NOT propagated to this layer —
  // they are handled inside each room component. Profile-level #unauthorized is also
  // treated as "no profile" by unwrapProfile() in useQueries.ts, so it never reaches here.
  const isRoomAuthError =
    error instanceof Error &&
    (error.message.includes("not authorized for this room") ||
      error.message.includes("Access denied"));

  if (
    loadingTimeout ||
    (isAuthenticated && error && isFetched && !isRoomAuthError)
  ) {
    const errorMessage = error
      ? `Failed to load user profile: ${error instanceof Error ? error.message : "Unknown error"}`
      : "Connection timeout while loading secure connection.";

    return (
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
        <div className="flex h-screen items-center justify-center bg-background p-4">
          <div className="flex flex-col items-center gap-6 max-w-md w-full text-center">
            <div className="rounded-full bg-destructive/10 p-6">
              <AlertCircle className="h-12 w-12 text-destructive" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-semibold">Connection Error</h2>
              <p className="text-sm text-muted-foreground">{errorMessage}</p>
              {retryCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  Retry attempt: {retryCount}
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <Button onClick={handleRetry} className="flex-1" size="lg">
                <RefreshCw className="mr-2 h-4 w-4" />
                Retry Connection
              </Button>
              <Button
                onClick={handleLogout}
                variant="outline"
                className="flex-1"
                size="lg"
              >
                Logout & Restart
              </Button>
            </div>
            <div className="mt-4 p-4 bg-muted/50 rounded-lg text-left w-full">
              <h3 className="text-sm font-medium mb-2">
                Troubleshooting Tips:
              </h3>
              <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                <li>Check your internet connection</li>
                <li>Try clearing browser cache and cookies</li>
                <li>Disable browser extensions that might interfere</li>
                <li>Try a different browser or incognito mode</li>
              </ul>
            </div>
          </div>
        </div>
        <Toaster />
      </ThemeProvider>
    );
  }

  // Show loading state
  if (
    isInitializing ||
    (isAuthenticated && profileLoading && !isFetched && !loadingTimeout)
  ) {
    const loadingMessage = isInitializing
      ? "Initializing authentication..."
      : "Loading secure connection...";

    return (
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
        <div className="flex h-screen items-center justify-center bg-background">
          <div className="flex flex-col items-center gap-6">
            <div className="relative">
              <div className="h-16 w-16 animate-spin rounded-full border-4 border-primary border-t-transparent" />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="h-8 w-8 rounded-full bg-primary/20" />
              </div>
            </div>
            <div className="text-center space-y-2">
              <p className="text-base font-medium">{loadingMessage}</p>
              <p className="text-xs text-muted-foreground">
                This may take a few moments...
              </p>
            </div>
          </div>
        </div>
        <Toaster />
      </ThemeProvider>
    );
  }

  // Show login page if not authenticated
  if (!isAuthenticated) {
    return (
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
        <LoginPage />
        <Toaster />
      </ThemeProvider>
    );
  }

  // Show main app
  // NOTE: Dashboard is always rendered once authenticated so its hooks are
  // mounted and ready, but all room-level queries inside it are gated on
  // `userProfile != null` — they will silently stay disabled until the
  // profile-setup modal is submitted and the profile query is refreshed.
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <Dashboard />
      {showProfileSetup && <ProfileSetupModal />}
      <Toaster />
    </ThemeProvider>
  );
}
