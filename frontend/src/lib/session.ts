export const SESSION_EXPIRED_EVENT = "ezspace:session-expired";
export const SESSION_EXPIRED_STORAGE_KEY = "ezspace_session_expired";
export const SESSION_EXPIRED_MESSAGE =
  "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại";

export function isJwtExpired(token?: string | null): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: number };
    if (typeof payload.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

export function isSessionExpiredResponse(status: number, message?: string): boolean {
  if (status !== 401 && status !== 403) return false;
  if (!message) return status === 401;
  return /hết hạn|token không hợp lệ|thiếu token|jwt|unauthorized/i.test(message);
}

export function triggerSessionExpired(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(SESSION_EXPIRED_STORAGE_KEY, "1");
  } catch {}
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}

export function consumeSessionExpiredFlag(): boolean {
  if (typeof window === "undefined") return false;
  let expired = false;
  try {
    if (sessionStorage.getItem(SESSION_EXPIRED_STORAGE_KEY) === "1") {
      sessionStorage.removeItem(SESSION_EXPIRED_STORAGE_KEY);
      expired = true;
    }
  } catch {}
  const params = new URLSearchParams(window.location.search);
  if (params.get("expired") === "1") {
    expired = true;
    params.delete("expired");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  }
  return expired;
}
