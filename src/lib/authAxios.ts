import axios, {
  AxiosError,
  AxiosInstance,
  AxiosRequestConfig,
  AxiosResponse,
} from "axios";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/utils/helpers";

import { endSession, isSessionEnding, refreshSessionProfile } from "@/lib/session";
import { shouldEndSessionOnAuthFailure } from "@/lib/sessionExpiry";
import { readApiError } from "@/lib/apiError";
import { canMakeRequest } from "@/lib/permissions";
import { isSessionExemptPath } from "@/lib/sessionExpiry";
import { requestPath, routeThroughProxy } from "@/lib/apiClient";
import { useUserStore } from "@/store/useUserStore";
import { hasSession } from "@/utils/CookiesFunc";

const isLogoutRequest = (path: string) => path.replace(/\/$/, "") === "/business/auth/logout";

interface ErrorResponseData {
  message?: string;
  [key: string]: unknown;
}

interface CustomAxiosError extends AxiosError {
  response?: AxiosResponse<ErrorResponseData>;
}

// Extend the AxiosRequestConfig to include a custom `silent` property
export interface CustomAxiosRequestConfig extends AxiosRequestConfig {
  silent?: boolean; // Add this to optionally suppress toast
}

const handleResponse = (response: AxiosResponse) => response;

function onPrivatePage() {
  return typeof window !== "undefined" && !isSessionExemptPath(window.location.pathname);
}

function endDeadSession(error: CustomAxiosError) {
  if (!onPrivatePage()) return;
  const { code } = readApiError(error);
  endSession(/deactivat|inactive/.test(code));
}

const handleError = async (error: CustomAxiosError) => {
  try {
    const isSilent = (error.config as CustomAxiosRequestConfig)?.silent;
    const status = error.response?.status;
    const path = requestPath(error.config);

    if (isSessionEnding()) {
      return Promise.reject(error.response ?? error);
    }

    // The proxy has already cleared the session cookie on a 401.
    if (status === 401) {
      endDeadSession(error);
      return Promise.reject(error.response ?? error);
    }
    if (status === 403) {
      if (shouldEndSessionOnAuthFailure(status, { hasSessionHint: hasSession(), path })) {
        endDeadSession(error);
        return Promise.reject(error.response ?? error);
      }
      useUserStore.setState({ sessionVerified: false });
      if (!path.replace(/\/$/, "").endsWith("/account_user/me")) refreshSessionProfile();
    }
    if (!isSilent) {
      const message = getApiErrorMessage(error, "An error occurred");
      toast.error(
        typeof message === "string" ? message : "An error occurred",
      );
    }
  } catch {
    // Never let error-display logic crash the app.
  }

  return Promise.reject(error.response ?? error);
};

/** Authenticated RaizServer client. Requests go through the /api/raiz proxy. */
export const AuthAxios: AxiosInstance = axios.create();

AuthAxios.interceptors.request.use(
  (config) => {
    const method = (config.method ?? "get").toLowerCase();
    const path = requestPath(config);
    const state = useUserStore.getState();

    if (isSessionEnding() && !isLogoutRequest(path)) {
      throw new axios.AxiosError("Session ended.", "ERR_SESSION_ENDED", config, undefined, {
        status: 401, statusText: "Unauthorized", data: { message: "Session ended." }, headers: {}, config,
      });
    }

    if (onPrivatePage() && !hasSession() && !isLogoutRequest(path)) {
      endSession();
      throw new axios.AxiosError("Session ended.", "ERR_SESSION_ENDED", config, undefined, {
        status: 401, statusText: "Unauthorized", data: { message: "Session ended." }, headers: {}, config,
      });
    }

    if (!canMakeRequest(state.sessionVerified ? state.user : null, method, path)) {
      throw new axios.AxiosError("Your role does not allow this action.", "ERR_FORBIDDEN", config, undefined, {
        status: 403, statusText: "Forbidden", data: { message: "Your role does not allow this action." }, headers: {}, config,
      });
    }

    if (["post", "patch"].includes(method)) {
      // Retain a caller-supplied key so retries of the same logical request
      // share an idempotency key.
      if (!config.headers["idempotency-key"]) {
        config.headers["idempotency-key"] = crypto.randomUUID();
      }
    }

    return routeThroughProxy(config);
  },
  (error) => Promise.reject(error),
);

AuthAxios.interceptors.response.use(handleResponse, handleError);
