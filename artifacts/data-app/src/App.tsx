import { type ReactNode, useEffect, useRef } from "react";
import { ClerkProvider, SignIn, SignUp, useClerk } from "@clerk/react";
import { shadcn } from "@clerk/themes";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ErrorBoundary } from "@/components/error-boundary";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Dashboard from "@/pages/dashboard";
import Submissions from "@/pages/submissions";
import { TeamRouteGuard } from "@/components/team-route-guard";
import { AuthActionsContext, clerkProxyUrl, clerkPubKey, isClerkEnabled } from "@/lib/auth";
import { Redirect, Route, Switch, useLocation, Router as WouterRouter } from "wouter";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnMount: true,
    },
  },
});

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "#315F50",
    colorForeground: "#303A3D",
    colorMutedForeground: "#596566",
    colorDanger: "#A43C32",
    colorBackground: "#FBF8F1",
    colorInput: "#FFFDF8",
    colorInputForeground: "#303A3D",
    colorNeutral: "#303A3D",
    fontFamily: "'Plus Jakarta Sans', sans-serif",
    borderRadius: "0.7rem",
  },
  elements: {
    cardBox: { backgroundColor: "#FBF8F1", borderRadius: "20px", width: "440px", maxWidth: "100%", overflow: "hidden" },
    card: { boxShadow: "none", border: "0", backgroundColor: "transparent" },
    footer: { boxShadow: "none", border: "0", backgroundColor: "transparent" },
    headerTitle: { color: "#303A3D", fontWeight: "700" },
    headerSubtitle: { color: "#596566" },
    socialButtonsBlockButtonText: { color: "#303A3D" },
    formFieldLabel: { color: "#303A3D", fontWeight: "600" },
    footerActionLink: { color: "#315F50", fontWeight: "700" },
    footerActionText: { color: "#596566" },
    dividerText: { color: "#596566" },
    formFieldInput: { backgroundColor: "#FFFDF8", color: "#303A3D", borderColor: "#D8D0C2" },
    formButtonPrimary: { backgroundColor: "#315F50", color: "#FBF8F1" },
    socialButtonsBlockButton: { borderColor: "#D8D0C2", backgroundColor: "#FFFDF8" },
    alertText: { color: "#303A3D" },
  },
};

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const cache = useQueryClient();
  const previousUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const nextUserId = user?.id ?? null;
      if (previousUserId.current !== undefined && previousUserId.current !== nextUserId) {
        cache.clear();
      }
      previousUserId.current = nextUserId;
    });
    return unsubscribe;
  }, [addListener, cache]);

  return null;
}

function ClerkAuthActionsBridge({ children }: { children: ReactNode }) {
  const { signOut } = useClerk();
  return (
    <AuthActionsContext.Provider value={{ signOut: (options) => signOut(options) }}>
      {children}
    </AuthActionsContext.Provider>
  );
}

function SignInPage() {
  if (!isClerkEnabled) return <Redirect to="/" />;
  return (
    <main className="min-h-[100dvh] bg-background px-4 py-10 flex items-center justify-center">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} />
    </main>
  );
}

function SignUpPage() {
  if (!isClerkEnabled) return <Redirect to="/" />;
  return (
    <main className="min-h-[100dvh] bg-background px-4 py-10 flex items-center justify-center">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} />
    </main>
  );
}

function DashboardRoute() {
  return (
    <TeamRouteGuard>
      <Dashboard />
    </TeamRouteGuard>
  );
}

function SubmissionsRoute() {
  return (
    <TeamRouteGuard>
      <Submissions />
    </TeamRouteGuard>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function AppShell() {
  return (
    <TooltipProvider>
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={DashboardRoute} />
          <Route path="/submissions" component={SubmissionsRoute} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
      <Toaster />
    </TooltipProvider>
  );
}

function RoutedApp() {
  const [, setLocation] = useLocation();
  if (!isClerkEnabled || !clerkPubKey) {
    return (
      <QueryClientProvider client={queryClient}>
        <AppShell />
      </QueryClientProvider>
    );
  }
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: "Welcome back", subtitle: "Sign in to the Modern Cents team view" } },
        signUp: { start: { title: "Join the team", subtitle: "Create your Modern Cents team account" } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <ClerkAuthActionsBridge>
          <AppShell />
        </ClerkAuthActionsBridge>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <RoutedApp />
    </WouterRouter>
  );
}

export default App;
