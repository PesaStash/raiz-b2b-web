"use client";
import { usePathname } from "next/navigation";
import { isSessionExemptPath } from "@/lib/sessionExpiry";
import {
  endSession,
  hidePrivateSessionState,
  isSessionEnding,
} from "@/lib/session";
import { useCallback, useRef } from "react";
import { useIdleTimer } from "react-idle-timer";
import { LogoutApi } from "@/services/auth";
import { useUserStore } from "@/store/useUserStore";
import {
  clearUsdOnboardingCase,
  clearUsdOnboardingSessionState,
} from "@/lib/hooks/useUsdOnboarding";
import { clearUserDataSessionFlag, pushDataLayerEvent } from "@/utils/analytics/dataLayer";
import { getAnalyticsUserId } from "@/utils/analytics/userProps";

const AUTO_LOGOUT_TIME = 10 * 60 * 1000; //  10 mins
const LOGOUT_REVOKE_TIMEOUT_MS = 3000;

export const useAutoLogout = () => {
  const pathname = usePathname();
  const finishing = useRef(false);

  const finishIdleLogout = useCallback(() => {
    if (isSessionExemptPath(pathname) || finishing.current) return;
    finishing.current = true;

    const user = useUserStore.getState().user;
    pushDataLayerEvent("logout", {
      user_id: getAnalyticsUserId(user) || undefined,
    });
    clearUserDataSessionFlag();
    clearUsdOnboardingSessionState();
    const entityId = user?.business_account?.entity_id;
    if (entityId) clearUsdOnboardingCase(entityId);

    // Hide signed-in data before the revoke call so a slow or failed logout
    // cannot leave balances and account details on screen.
    hidePrivateSessionState();

    let redirected = false;
    const redirect = () => {
      if (redirected) return;
      redirected = true;
      endSession();
    };
    const timer = window.setTimeout(redirect, LOGOUT_REVOKE_TIMEOUT_MS);
    void LogoutApi()
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timer);
        redirect();
      });
  }, [pathname]);

  const onIdle = useCallback(() => {
    if (isSessionExemptPath(pathname) || isSessionEnding()) return;
    finishIdleLogout();
  }, [finishIdleLogout, pathname]);

  useIdleTimer({
    onIdle,
    timeout: AUTO_LOGOUT_TIME,
    crossTab: true,
    name: "auth-idle-timer",
  });
};
