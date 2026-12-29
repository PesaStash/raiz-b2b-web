"use client";
import {
  endSession,
  isSessionEnding,
  sessionGeneration,
  subscribeSessionEnding,
} from "@/lib/session";
import { isInactiveFlag } from "@/lib/permissions";
import { isSessionExemptPath } from "@/lib/sessionExpiry";
import { FetchUserApi } from "@/services/user";
import { FetchTreasuryBalancesApi } from "@/services/globalBalance";
import { isWalletOnly } from "@/lib/businessWallets";
import { useUserStore } from "@/store/useUserStore";
import { IUser } from "@/types/user";
import { hasSession } from "@/utils/CookiesFunc";
import { trackUserDataOnce } from "@/utils/analytics/userProps";
import { useQuery } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

export const useUser = (options?: { enabled?: boolean }) => {
  const { user, setUser, clearUser, updateUser, showBalance, setShowBalance } =
    useUserStore();
  const pathname = usePathname();
  const signedIn = hasSession();
  const sessionEnding = useSyncExternalStore(
    subscribeSessionEnding,
    isSessionEnding,
    () => false,
  );
  // Never fetch the authenticated profile on public payment-link pages.
  const isPaymentLink = isSessionExemptPath(pathname ?? "");
  const sessionAlive = signedIn && !sessionEnding;
  const shouldFetch =
    (options?.enabled ?? true) && sessionAlive && !isPaymentLink;

  const {
    data: userData,
    dataUpdatedAt,
    isLoading: isFetching,
    error: fetchError,
    isSuccess,
    isError,
    refetch,
    isRefetching,
  } = useQuery<IUser, AxiosError>({
    queryKey: ["user"],
    queryFn: async () => {
      const generation = sessionGeneration();
      const result = await FetchUserApi();
      if (generation !== sessionGeneration()) throw new Error("Session ended");
      if (isInactiveFlag(result.active)) { endSession(true); throw new Error("Access deactivated"); }
      const account = result.business_account;
      if (account?.balance_model === "ngn_usd_v2" || account?.wallets?.some(isWalletOnly)) {
        const treasury = await FetchTreasuryBalancesApi().catch(() => null);
        if (generation !== sessionGeneration()) throw new Error("Session ended");
        if (treasury?.balance_model === "ngn_usd_v2" && Array.isArray(treasury.balances)) {
          return { ...result, business_account: { ...account, ...treasury } };
        }
      }
      return result;
    },
    staleTime: 30000,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: true,
    refetchInterval: 60000,
    retry: false,
    enabled: shouldFetch,
  });

  useEffect(() => {
    if (isSuccess && userData && shouldFetch && hasSession()) {
      setUser(userData);
      trackUserDataOnce(userData);
    }
  }, [isSuccess, userData, dataUpdatedAt, setUser, shouldFetch]);

  useEffect(() => {
    if (isError && fetchError) {
      useUserStore.setState({
        error: fetchError instanceof Error ? fetchError.message : "Fetch error",
      });
    }
  }, [isError, fetchError]);

  useEffect(() => {
    if (isPaymentLink || sessionAlive) return;
    if (user || signedIn) endSession();
  }, [isPaymentLink, sessionAlive, user, signedIn]);

  return {
    user: sessionAlive ? (userData || user || undefined) : undefined,
    isLoading: sessionAlive && isFetching,
    error: fetchError,
    setUser,
    updateUser,
    clearUser,
    // refetch() bypasses `enabled`; block it on payment-link pages.
    refetch: isPaymentLink || !sessionAlive ? (async () => undefined as never) : refetch,
    isRefetching,
    showBalance,
    setShowBalance,
  };
};

export type UseUserReturn = ReturnType<typeof useUser>;
