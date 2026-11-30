import { useClerk, useAuth, useUser } from "@clerk/react";
import type { ReactNode } from "react";
import { Redirect } from "wouter";
import { LockKeyhole, LogOut } from "lucide-react";
import { isClerkEnabled } from "@/lib/auth";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function ClerkTeamRouteGuard({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { isLoaded: userLoaded, user } = useUser();
  const { signOut } = useClerk();
  const allowedDomain = (import.meta.env.VITE_TALLY_ALLOWED_EMAIL_DOMAIN ?? "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  const primaryEmail = user?.primaryEmailAddress;
  const email = primaryEmail?.emailAddress ?? "";
  const emailDomain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  const authorized = Boolean(
    allowedDomain &&
      primaryEmail?.verification?.status === "verified" &&
      email.includes("@") &&
      emailDomain === allowedDomain,
  );

  if (!isLoaded || !userLoaded) {
    return (
      <main className="min-h-[100dvh] bg-background p-5 sm:p-8" aria-busy="true">
        <div className="mx-auto max-w-6xl">
          <div className="h-9 w-56 animate-pulse rounded bg-muted" />
          <div className="mt-8 h-44 animate-pulse rounded-2xl bg-muted" />
        </div>
      </main>
    );
  }

  if (!isSignedIn) return <Redirect to="/sign-in" />;

  if (!authorized) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-background px-5 py-8">
        <section
          className="w-full max-w-xl rounded-2xl border border-border bg-card p-7 shadow-sm sm:p-10"
          aria-labelledby="team-access-heading"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <LockKeyhole aria-hidden="true" size={22} />
          </div>
          <p className="mt-6 text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
            Private team workspace
          </p>
          <h1 id="team-access-heading" className="mt-2 text-3xl font-bold tracking-tight">
            Access not available
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground" data-testid="status-team-access-denied">
            Use a signed-in account with a verified primary email at the approved Modern Cents team domain.
          </p>
          <button
            type="button"
            onClick={() => void signOut({ redirectUrl: `${basePath}/sign-in` })}
            className="focus-ring mt-7 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
            data-testid="button-team-access-sign-out"
          >
            <LogOut size={16} aria-hidden="true" />
            Sign out
          </button>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}

export function TeamRouteGuard({ children }: { children: ReactNode }) {
  if (!isClerkEnabled) {
    return <>{children}</>;
  }
  return <ClerkTeamRouteGuard>{children}</ClerkTeamRouteGuard>;
}
