import type { QueryClient } from "@tanstack/react-query";
import { clearSessionHint } from "@/utils/CookiesFunc";
import { useUserStore } from "@/store/useUserStore";
import { useSendStore } from "@/store/Send";
import { useSwapStore } from "@/store/Swap";
import { useTopupStore } from "@/store/TopUp";
import { useCryptoSwapStore } from "@/store/CryptoSwap";
import { clearPendingCardCheckout } from "@/lib/cardCheckoutSession";

let client: QueryClient | undefined;
let generation = 0;
let ending = false;
let redirecting = false;
const endingListeners = new Set<() => void>();

export const sessionGeneration = () => generation;
export const isSessionEnding = () => ending;
export function subscribeSessionEnding(listener: () => void) {
  endingListeners.add(listener);
  return () => {
    endingListeners.delete(listener);
  };
}
function notifySessionEnding() {
  for (const listener of endingListeners) listener();
}
export function markSessionEnding() {
  if (ending) return;
  ending = true;
  notifySessionEnding();
}
export function resetSessionEnding() {
  if (!ending && !redirecting) return;
  ending = false;
  redirecting = false;
  notifySessionEnding();
}
export function registerSessionClient(queryClient: QueryClient) {
  client = queryClient;
  return () => { if (client === queryClient) client = undefined; };
}
export function refreshSessionProfile() {
  if (ending) return;
  void client?.invalidateQueries({ queryKey: ["user"] });
}

function clearPrivateClientState() {
  generation += 1;
  void client?.cancelQueries();
  client?.clear();
  const entityId = useUserStore.getState().user?.business_account?.entity_id;
  if (typeof window !== "undefined" && entityId) localStorage.removeItem(`usd-onboarding-case:${entityId}`);
  clearPendingCardCheckout(entityId);
  useUserStore.getState().clearUser();
  useUserStore.persist.clearStorage();
  useSendStore.setState(useSendStore.getInitialState());
  useSwapStore.setState(useSwapStore.getInitialState());
  useTopupStore.setState(useTopupStore.getInitialState());
  useCryptoSwapStore.setState(useCryptoSwapStore.getInitialState());
  if (typeof window !== "undefined") {
    // These session-only stores contain onboarding state for the old business.
    for (const key of Object.keys(sessionStorage)) {
      if (/usd.onboarding|usd-onboarding|user_data|user-data|analytics.user/i.test(key)) sessionStorage.removeItem(key);
    }
  }
}

/** Hide signed-in data immediately while the session cookie is still available for logout. */
export function hidePrivateSessionState() {
  markSessionEnding();
  clearPrivateClientState();
}

export function clearLocalSession() {
  markSessionEnding();
  clearSessionHint();
  if (typeof window !== "undefined") {
    // Clears the httpOnly session cookie, which scripts cannot remove.
    void fetch("/api/auth/session", {
      method: "DELETE",
      headers: { "x-raiz-client": "web" },
      keepalive: true,
    }).catch(() => undefined);
  }
  clearPrivateClientState();
}
export function endSession(deactivated = false) {
  clearLocalSession();
  if (typeof window === "undefined" || redirecting) return;
  redirecting = true;
  window.location.replace(deactivated ? "/login?reason=deactivated" : "/login");
}
