/**
 * Public frontend environment reader.
 *
 * Uses static property access (`process.env.NEXT_PUBLIC_API_BASE_URL`) so Next.js
 * can inline the value into client bundles when configured. Never guesses a URL or port.
 */

export function getApiBaseUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!raw) {
    return null;
  }

  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : null;
}

export function isApiConfigured(): boolean {
  return getApiBaseUrl() !== null;
}
