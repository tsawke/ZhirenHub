const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000/api/v1";

type ApiPayload<T> = {
  data?: T;
  meta?: Record<string, unknown>;
  error?: { code: string; message: string; details?: Record<string, unknown> };
};

export type SessionUser = {
  id: string;
  displayName: string;
  username?: string;
  platformRole: string;
  permissions: string[];
  isRoot?: boolean;
  expiresAt?: string;
  reauthenticatedUntil?: string | null;
};

export class AdminApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
  }
}

export function getToken() {
  return window.sessionStorage.getItem("zhirenhub.admin.token") ?? "";
}

export function setSession(token: string, user: SessionUser) {
  window.sessionStorage.setItem("zhirenhub.admin.token", token);
  window.sessionStorage.setItem("zhirenhub.admin.user", JSON.stringify(user));
}

export function getSessionUser(): SessionUser | null {
  const raw = window.sessionStorage.getItem("zhirenhub.admin.user");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    clearSession();
    return null;
  }
}

export function clearSession() {
  window.sessionStorage.removeItem("zhirenhub.admin.token");
  window.sessionStorage.removeItem("zhirenhub.admin.user");
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: getToken() ? `Bearer ${getToken()}` : ""
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = (await response.json().catch(() => ({}))) as ApiPayload<T>;
  if (!response.ok || payload.error) {
    if (response.status === 401) {
      clearSession();
      window.dispatchEvent(new Event("zhirenhub:session-expired"));
    }
    if (payload.error?.code === "REAUTH_REQUIRED")
      window.dispatchEvent(new Event("zhirenhub:reauth-required"));
    throw new AdminApiError(
      payload.error?.message ?? `HTTP ${response.status}`,
      response.status,
      payload.error?.code
    );
  }
  return payload.data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  login: (credentials: { username: string; password: string; totpCode: string }) =>
    request<{ token: string; user: SessionUser }>("POST", "/admin/auth/login", credentials),
  reauth: (credentials: { password: string; totpCode: string }) =>
    request<{ reauthenticatedUntil: string }>("POST", "/admin/auth/reauth", credentials),
  demoAccounts: () =>
    request<Array<{ username: string; displayName: string; roles: string[]; isRoot: boolean }>>(
      "GET",
      "/admin/auth/demo-accounts"
    ),
  devLogin: (username: string) =>
    request<{ token: string; user: SessionUser }>("POST", "/admin/auth/demo-login", { username }),
  logout: () => request<{ ok: boolean }>("POST", "/admin/auth/logout"),
  download: async (path: string, filename: string) => {
    const response = await fetch(`${API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as ApiPayload<never>;
      if (response.status === 401) {
        clearSession();
        window.dispatchEvent(new Event("zhirenhub:session-expired"));
      }
      if (payload.error?.code === "REAUTH_REQUIRED")
        window.dispatchEvent(new Event("zhirenhub:reauth-required"));
      throw new AdminApiError(
        payload.error?.message ?? `HTTP ${response.status}`,
        response.status,
        payload.error?.code
      );
    }
    const url = URL.createObjectURL(await response.blob());
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }
};
