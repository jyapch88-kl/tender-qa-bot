import { useEffect, useRef } from "react";
import { ClerkProvider, SignIn, SignUp, Show, useClerk, useUser } from "@clerk/react";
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
  const { isSignedIn } = useUser();
  const { data: user, isLoading } = useGetMe({ query: { queryKey: getGetMeQueryKey(), enabled: !!isSignedIn } });

  useEffect(() => {
    if (!isLoading && user) {
      if (user.status === "pending") {
        setLocation("/pending");
      } else if (user.status === "revoked") {
        setLocation("/"); // Access revoked
      } else if (requireRole && user.role !== requireRole) {
        setLocation("/chat"); // Unauthorized for admin
      }
    }
  }, [user, isLoading, setLocation, requireRole]);

  if (isLoading) {
    return <div className="flex items-center justify-center min-h-screen"><div className="animate-pulse">Loading access...</div></div>;
  }

  if (user?.status === "approved" && (!requireRole || user.role === requireRole)) {
    return <>{children}</>;
  }

  return null;
}

function HomeRedirect() {
  const [, setLocation] = useLocation();
  const { isSignedIn } = useUser();
  const { data: user, isLoading } = useGetMe({
    query: { 
      queryKey: getGetMeQueryKey(),
      enabled: !!isSignedIn
    }
  });

  return (
    <>
      <Show when="signed-in">
        {isLoading ? (
          <div className="flex items-center justify-center min-h-screen"><div className="animate-pulse">Loading access...</div></div>
        ) : user?.status === "approved" ? (
          <ChatLayout>
            <Chat />
          </ChatLayout>
        ) : user?.status === "pending" ? (
          <Pending />
        ) : (
          <div className="flex items-center justify-center min-h-screen">Access Revoked</div>
        )}
      </Show>
      <Show when="signed-out">
        <Home />
      </Show>
    </>
  );
}

function RedirectTo({ to }: { to: string }) {
  const [, setLocation] = useLocation();
  useEffect(() => { setLocation(to, { replace: true }); }, [to, setLocation]);
  return null;
}

function AppRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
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
              <Show when="signed-in">
                <AuthGuard>
                  <ChatLayout>
                    <Chat />
                  </ChatLayout>
                </AuthGuard>
              </Show>
              <Show when="signed-out">
                <RedirectTo to="/" />
              </Show>
            </Route>
            <Route path="/admin">
              <Show when="signed-in">
                <AuthGuard requireRole="admin">
                  <ChatLayout>
                    <Admin />
                  </ChatLayout>
                </AuthGuard>
              </Show>
              <Show when="signed-out">
                <RedirectTo to="/" />
              </Show>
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
