"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useStore } from "@/store";
import { clearAuthCookies, hasAuthTokenCookie, setAuthCookies } from "@/lib/authCookies";
import {
  isJwtExpired,
  isSessionExpiredResponse,
  SESSION_EXPIRED_EVENT,
  SESSION_EXPIRED_STORAGE_KEY,
} from "@/lib/session";

const PUBLIC_PATHS = ["/login"];
const ADMIN_PATHS = ["/admin"];
const OPEN_PATHS = ["/policy"];
const IGNORED_FROM_PATHS = ["/", "/explore", "/profile", "/login", "/policy"];

function isPublicPath(path: string) {
  return PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + "/"));
}
function isOpenPath(path: string) {
  return OPEN_PATHS.some((p) => path === p || path.startsWith(p + "/"));
}
function isAdminPath(path: string) {
  return ADMIN_PATHS.some((p) => path === p || path.startsWith(p + "/"));
}

/**
 * Inner guard — dùng useSearchParams nên cần Suspense bên ngoài.
 * Chờ Zustand persist hydrate xong rồi mới redirect để tránh redirect sai
 * khi user vẫn còn trong localStorage nhưng Zustand chưa load xong.
 */
function AuthGuardInner({ children }: { children: React.ReactNode }) {
  const user = useStore((s) => s.user);
  const logout = useStore((s) => s.logout);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [hydrated, setHydrated] = useState(false);
  const handlingExpiryRef = useRef(false);

  const handleSessionExpired = useCallback(() => {
    if (handlingExpiryRef.current) return;
    handlingExpiryRef.current = true;
    try {
      sessionStorage.setItem(SESSION_EXPIRED_STORAGE_KEY, "1");
    } catch { }
    logout();
    router.replace("/login?expired=1");
  }, [logout, router]);

  useEffect(() => {
    if (isPublicPath(pathname)) {
      handlingExpiryRef.current = false;
    }
  }, [pathname]);

  // Chặn mọi API có Bearer token trả về 401/403 hết hạn để tự đăng xuất
  useEffect(() => {
    if (typeof window === "undefined") return;
    const originalFetch = window.fetch.bind(window);
    const hasBearerHeader = (init?: RequestInit, input?: RequestInfo | URL) => {
      if (init?.headers) {
        const h = new Headers(init.headers);
        const auth = h.get("authorization");
        if (auth && /^Bearer\s+.+/i.test(auth)) return true;
      }
      if (input instanceof Request) {
        const auth = input.headers.get("authorization");
        if (auth && /^Bearer\s+.+/i.test(auth)) return true;
      }
      return false;
    };

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init);
      if (
        (response.status === 401 || response.status === 403) &&
        hasBearerHeader(init, input)
      ) {
        try {
          const payload = await response.clone().json();
          if (isSessionExpiredResponse(response.status, payload?.message)) {
            handleSessionExpired();
          }
        } catch {
          if (response.status === 401) {
            handleSessionExpired();
          }
        }
      }
      return response;
    };

    const onExpired = () => handleSessionExpired();
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => {
      window.fetch = originalFetch;
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    };
  }, [handleSessionExpired]);

  // Đợi Zustand persist rehydrate từ localStorage
  useEffect(() => {
    // useStore.persist.hasHydrated() đồng bộ sau khi hydrate
    const unsub = useStore.persist.onFinishHydration(() => {
      setHydrated(true);
    });
    // Nếu đã hydrate rồi thì set luôn
    if (useStore.persist.hasHydrated()) {
      setHydrated(true);
    }
    return unsub;
  }, []);

  useEffect(() => {
    if (!hydrated) return;

    if (user?.token && isJwtExpired(user.token)) {
      handleSessionExpired();
      return;
    }

    const isAdmin = user?.role === "admin" || user?.role === "owner";

    if (!user && !isPublicPath(pathname) && !isOpenPath(pathname)) {
      clearAuthCookies();
      try {
        localStorage.removeItem("ezspace_token");
      } catch { }
      const shouldSaveFrom = !IGNORED_FROM_PATHS.includes(pathname);
      const from = shouldSaveFrom ? `?from=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${from}`);
    } else if (user && isPublicPath(pathname)) {
      if (!hasAuthTokenCookie()) {
        const storedToken = (() => {
          try {
            return localStorage.getItem("ezspace_token") || "";
          } catch {
            return "";
          }
        })();
        setAuthCookies(user.token || storedToken || "ezspace-session", user.role || "customer");
      }
      const fromParam = searchParams?.get("from");
      const isSafeFrom =
        Boolean(fromParam) &&
        fromParam!.startsWith("/") &&
        !fromParam!.startsWith("//") &&
        !IGNORED_FROM_PATHS.includes(fromParam!);
      const destination = isSafeFrom ? fromParam! : isAdmin ? "/admin" : "/explore";
      router.replace(destination);
    } else if (user && !isAdmin && isAdminPath(pathname)) {
      router.replace("/explore");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, user, pathname]);

  const isAdmin = user?.role === "admin" || user?.role === "owner";
  const isProtectedRoute = !isPublicPath(pathname) && !isOpenPath(pathname);
  const shouldHideChildren =
    (isProtectedRoute && (!hydrated || !user || (isAdminPath(pathname) && !isAdmin))) ||
    (hydrated && Boolean(user) && isPublicPath(pathname));

  if (shouldHideChildren) {
    return (
      <div className="w-full max-w-[430px] h-screen bg-white shadow-xl flex flex-col items-center justify-center gap-3 text-slate-500">
        <div className="w-8 h-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
        <p className="text-xs font-semibold">Đang kiểm tra phiên đăng nhập...</p>
      </div>
    );
  }

  return <>{children}</>;
}

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <AuthGuardInner>{children}</AuthGuardInner>
    </Suspense>
  );
}
