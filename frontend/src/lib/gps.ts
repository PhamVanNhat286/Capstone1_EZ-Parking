export type GpsStatus = "active" | "off" | "denied" | "unset";

export interface GpsCoords {
  lat: number;
  lng: number;
  updatedAt?: number;
}

export interface GpsState {
  status: GpsStatus;
  enabled: boolean;
  coords: GpsCoords | null;
}

export type GpsRequestResult =
  | { ok: true; coords: GpsCoords }
  | {
      ok: false;
      reason: "unsupported" | "denied" | "unavailable" | "timeout";
      fallbackCoords: GpsCoords | null;
    };

const STATUS_KEY = "ez_gps_status";
const COORDS_KEY = "ez_gps_coords";
const LEGACY_DENIED_KEY = "ezspace_gps_denied";
export const GPS_CHANGE_EVENT = "ez-gps-change";

function emitGpsChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(GPS_CHANGE_EVENT));
  }
}

function parseCoords(raw: string | null): GpsCoords | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed?.lat === "number" && typeof parsed?.lng === "number") {
      return {
        lat: parsed.lat,
        lng: parsed.lng,
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : undefined,
      };
    }
  } catch {
    // ignore invalid JSON
  }
  return null;
}

export function readGpsState(): GpsState {
  if (typeof window === "undefined") {
    return { status: "unset", enabled: false, coords: null };
  }
  try {
    const rawStatus =
      localStorage.getItem(STATUS_KEY) || sessionStorage.getItem(STATUS_KEY);
    const coords =
      parseCoords(localStorage.getItem(COORDS_KEY)) ||
      parseCoords(sessionStorage.getItem(COORDS_KEY));

    const status: GpsStatus =
      rawStatus === "active"
        ? "active"
        : rawStatus === "off"
          ? "off"
          : rawStatus === "denied"
            ? "denied"
            : "unset";

    return {
      status,
      enabled: status === "active",
      coords: status === "active" ? coords : null,
    };
  } catch {
    return { status: "unset", enabled: false, coords: null };
  }
}

export function setGpsActiveStatus(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STATUS_KEY, "active");
    sessionStorage.setItem(STATUS_KEY, "active");
    sessionStorage.removeItem(LEGACY_DENIED_KEY);
  } catch {
    // ignore storage errors
  }
  emitGpsChange();
}

export function saveGpsCoords(lat: number, lng: number): GpsCoords {
  const coords: GpsCoords = { lat, lng, updatedAt: Date.now() };
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(coords);
      localStorage.setItem(COORDS_KEY, serialized);
      sessionStorage.setItem(COORDS_KEY, serialized);
      localStorage.setItem(STATUS_KEY, "active");
      sessionStorage.setItem(STATUS_KEY, "active");
      sessionStorage.removeItem(LEGACY_DENIED_KEY);
    } catch {
      // ignore storage errors
    }
    emitGpsChange();
  }
  return coords;
}

export function setGpsOff(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STATUS_KEY, "off");
    sessionStorage.setItem(STATUS_KEY, "off");
    localStorage.removeItem(COORDS_KEY);
    sessionStorage.removeItem(COORDS_KEY);
    sessionStorage.removeItem(LEGACY_DENIED_KEY);
  } catch {
    // ignore storage errors
  }
  emitGpsChange();
}

export function setGpsDenied(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STATUS_KEY, "denied");
    sessionStorage.setItem(STATUS_KEY, "denied");
    localStorage.removeItem(COORDS_KEY);
    sessionStorage.removeItem(COORDS_KEY);
    sessionStorage.setItem(LEGACY_DENIED_KEY, "true");
  } catch {
    // ignore storage errors
  }
  emitGpsChange();
}

export function requestBrowserGps(options?: {
  markActiveImmediately?: boolean;
  timeout?: number;
}): Promise<GpsRequestResult> {
  const existing = readGpsState();
  if (options?.markActiveImmediately) {
    setGpsActiveStatus();
  }

  if (typeof window === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve({
      ok: false,
      reason: "unsupported",
      fallbackCoords: existing.coords,
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = saveGpsCoords(pos.coords.latitude, pos.coords.longitude);
        resolve({ ok: true, coords });
      },
      (err) => {
        // Chỉ đánh dấu "denied" khi trình duyệt thực sự từ chối quyền vị trí (PERMISSION_DENIED = 1).
        // Các lỗi tạm thời (TIMEOUT / POSITION_UNAVAILABLE) không được tự tắt GPS của người dùng.
        if (err.code === err.PERMISSION_DENIED) {
          setGpsDenied();
          resolve({ ok: false, reason: "denied", fallbackCoords: null });
          return;
        }
        const reason = err.code === err.TIMEOUT ? "timeout" : "unavailable";
        resolve({
          ok: false,
          reason,
          fallbackCoords: readGpsState().coords,
        });
      },
      {
        enableHighAccuracy: false,
        timeout: options?.timeout ?? 10_000,
        maximumAge: 300_000,
      },
    );
  });
}
