import { createContext, useContext } from "react";
import { publishableKeyFromHost } from "@clerk/react/internal";

export const clerkPubKey = publishableKeyFromHost(
  typeof window !== "undefined" ? window.location.hostname : "",
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);
export const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
export const isClerkEnabled = Boolean(clerkPubKey);

export type SignOutFn = (options?: { redirectUrl?: string }) => Promise<void>;

export const AuthActionsContext = createContext<{ signOut: SignOutFn }>({
  signOut: async () => {},
});

export function useSafeSignOut(): { signOut: SignOutFn; isClerkEnabled: boolean } {
  const { signOut } = useContext(AuthActionsContext);
  return { signOut, isClerkEnabled };
}
