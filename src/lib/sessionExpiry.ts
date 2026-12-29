import { isPublicPath } from "./permissions.ts";

/** Kept in sync with `CARD_CALLBACK_PATH` so Node tests can load this module. */
const CARD_CALLBACK_PATH = "/fund-wallet/paystack/callback";

/** Pages that may be opened without a web session and must not force login. */
export function isSessionExemptPath(path: string): boolean {
  const normalised = path.replace(/\/$/, "") || "/";
  return isPublicPath(path) || normalised === CARD_CALLBACK_PATH;
}

/** True when the failing call is the signed-in profile endpoint. */
export function isProfilePath(path: string): boolean {
  return path.replace(/\/$/, "").endsWith("/account_user/me");
}

/**
 * Dead sessions must log the user out instead of surfacing API errors.
 * A 403 ends the session only when the hint cookie is already gone, or when
 * the profile endpoint itself is forbidden. Live permission 403s stay on-page.
 */
export function shouldEndSessionOnAuthFailure(
  status: number | undefined,
  options: { hasSessionHint: boolean; path: string },
): boolean {
  if (status === 401) return true;
  if (status !== 403) return false;
  return !options.hasSessionHint || isProfilePath(options.path);
}
