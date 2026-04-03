import { useEffect, useRef } from "react";
import { ClerkProvider, SignIn, SignUp, useClerk, useUser } from "@clerk/react";
import { Switch, Route, useLocation, Router as WouterRouter } from "wouter";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";

import { useGetMe, getGetMeQueryKey } from "@workspace/api-client-react";
import Home from "@/pages/home";
import Pending from "@/pages/auth/pending";
import ChatLayout from "@/components/layout/chat-layout";
import Chat from "@/pages/chat";
import Admin from "@/pages/admin";
import NotFound from "@/pages/not-found";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useVersionCheck } from "@/hooks/use-version-check";

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const clerkProxyUrl = import.meta.env.PROD ? import.meta.env.VITE_CLERK_PROXY_URL : undefined;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
}

const Spinner = () => (
  <div className="flex items-center justify-center min-h-screen">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
  </div>
);

function SignInPage() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-muted/30">
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
        fallbackRedirectUrl={`${basePath || "/"}`}
        forceRedirectUrl={undefined}
      />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-muted/30">
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        signInUrl={`${basePath}/sign-in`}
        fallbackRedirectUrl={`${basePath || "/"}`}
        forceRedirectUrl={undefined}
      />
    </div>
  );
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const client = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        client.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, client]);

  return null;
}

function AuthGuard({ children, requireRole }: { children: React.ReactNode, requireRole?: "admin" }) {
  const [, setLocation] = useLocation();
  const { isLoaded, isSignedIn } = useUser();
  const { data: user, isLoading } = useGetMe({ query: { queryKey: getGetMeQueryKey(), enabled: !!isSignedIn } });

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) { setLocation("/"); return; }
    if (!isLoading && user) {
      if (user.status === "pending") {
        setLocation("/pending");
      } else if (user.status === "revoked") {
        setLocation("/");
      } else if (requireRole && user.role !== requireRole) {
        setLocation("/chat");
      }
    }
  }, [isLoaded, isSignedIn, user, isLoading, setLocation, requireRole]);

  if (!isLoaded || isLoading) return <Spinner />;

  if (user?.status === "approved" && (!requireRole || user.role === requireRole)) {
    return <>{children}</>;
  }

  return <Spinner />;
}

function HomeRedirect() {
  const { isLoaded, isSignedIn } = useUser();
  const { data: user, isLoading } = useGetMe({
    query: {
      queryKey: getGetMeQueryKey(),
      enabled: !!isSignedIn
    }
  });

  if (!isLoaded) return <Spinner />;

  if (!isSignedIn) return <Home />;

  if (isLoading) return <Spinner />;

  if (user?.status === "approved") {
    return <ChatLayout><Chat /></ChatLayout>;
  }
  if (user?.status === "pending") {
    return <Pending />;
  }
  return <div className="flex items-center justify-center min-h-screen">Access Revoked</div>;
}

function RedirectTo({ to }: { to: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => { setLocation(to, { replace: true }); }, [to, setLocation]);
  return null;
}

function AppRoutes() {
  const [, setLocation] = useLocation();
  useVersionCheck();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      routerPush={(to) => {
        if (/^https?:\/\//.test(to)) { window.location.href = to; }
        else { setLocation(stripBase(to)); }
      }}
      routerReplace={(to) => {
        if (/^https?:\/\//.test(to)) { window.location.replace(to); }
        else { setLocation(stripBase(to), { replace: true }); }
      }}
    >
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <ClerkQueryClientCacheInvalidator />
          <Switch>
            <Route path="/" component={HomeRedirect} />
            <Route path="/sign-in/*?" component={SignInPage} />
            <Route path="/sign-up/*?" component={SignUpPage} />
            <Route path="/pending" component={Pending} />
            <Route path="/chat">
              <AuthGuard>
                <ChatLayout>
                  <Chat />
                </ChatLayout>
              </AuthGuard>
            </Route>
            <Route path="/admin">
              <AuthGuard requireRole="admin">
                <ChatLayout>
                  <Admin />
                </ChatLayout>
              </AuthGuard>
            </Route>
            <Route component={NotFound} />
          </Switch>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <AppRoutes />
    </WouterRouter>
  );
}

export default App;
