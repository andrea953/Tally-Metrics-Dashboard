const CLERK_SESSION_PATH = /(\/api\/__clerk\/v1\/client\/sessions\/)[^/?]+/gi;

export function safeRequestLogUrl(url?: string): string | undefined {
  if (!url) return url;
  return url
    .split("?")[0]
    .replace(CLERK_SESSION_PATH, "$1[redacted]");
}
