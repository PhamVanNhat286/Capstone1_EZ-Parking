"use client";

import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  Mic,
  SlidersHorizontal,
  MapPin,
  Bell,
  ChevronDown,
  ChevronRight,
  Car,
  Zap,
  Umbrella,
  Navigation,
  Tag,
  Clock,
  PlusCircle,
  CreditCard,
  CheckCircle,
  Camera,
  QrCode,
  UserPen,
  BadgePercent,
  Sparkles,
  Bot,
  X,
  ArrowUpLeft,
  Navigation2,
  Heart,
} from "lucide-react";
import { clsx } from "clsx";
import { lots, Lot, findFallbackLot } from "@/lib/mock/lots";
import { getLotsApi, getReservationsApi } from "@/lib/api";
import { useStore } from "@/store";
import BottomSheet from "@/components/ui/BottomSheet";
import { getCurrentLotRate } from "@/lib/pricing";

const normalize = (str: string) =>
  str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// Hàm tính khoảng cách địa lý (km) theo công thức Haversine
function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Bán kính Trái Đất (km)
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
    Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function ExploreContent() {
  const router = useRouter();

  // Zustand Store
  const user = useStore((s) => s.user);
  const vehicles = useStore((s) => s.vehicles);
  const activeBooking = useStore((s) => s.activeBooking);
  const history = useStore((s) => s.history);
  const addToast = useStore((s) => s.addToast);
  const cancelBooking = useStore((s) => s.cancelBooking);
  const favoriteLots = useStore((s) => s.favoriteLots || []);
  const toggleFavoriteLot = useStore((s) => s.toggleFavoriteLot);

  const isLotFav = (lotId: string) =>
    favoriteLots.includes(lotId) ||
    ((lotId === "3" || lotId === "san-bay-t1") && favoriteLots.some((id) => id === "3" || id === "san-bay-t1")) ||
    ((lotId === "1" || lotId === "hai-chau-a") && favoriteLots.some((id) => id === "1" || id === "hai-chau-a")) ||
    ((lotId === "2" || lotId === "cau-rong") && favoriteLots.some((id) => id === "2" || id === "cau-rong"));

  const activeVehicle = vehicles.find((v) => v.isPrimary) || vehicles[0] || {
    plate: "43A-123.45",
    type: "SUV",
  };

  // GPS Location state
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isGpsActive, setIsGpsActive] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  const requestGpsLocation = (force = false) => {
    if (typeof window === "undefined") return;
    if (force) {
      setIsGpsActive(true);
      setCurrentArea("Vị trí hiện tại");
      try {
        sessionStorage.setItem("ez_gps_status", "active");
        localStorage.setItem("ez_gps_status", "active");
      } catch { }
    }
    if ("geolocation" in navigator) {
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          const coordsStr = JSON.stringify({ lat: latitude, lng: longitude });
          setUserLocation({ lat: latitude, lng: longitude });
          setIsGpsActive(true);
          setIsLocating(false);
          setCurrentArea("Vị trí hiện tại");
          try {
            sessionStorage.setItem("ez_gps_coords", coordsStr);
            sessionStorage.setItem("ez_gps_status", "active");
            localStorage.setItem("ez_gps_coords", coordsStr);
            localStorage.setItem("ez_gps_status", "active");
          } catch { }
        },
        (error) => {
          setIsLocating(false);
          if (error.code === 1) {
            setIsGpsActive(false);
            setCurrentArea("");
            setUserLocation(null);
            try {
              sessionStorage.setItem("ez_gps_status", "denied");
              sessionStorage.removeItem("ez_gps_coords");
              localStorage.setItem("ez_gps_status", "denied");
              localStorage.removeItem("ez_gps_coords");
            } catch { }
            if (force) {
              addToast("Trình duyệt đang chặn quyền truy cập vị trí (GPS)", "error");
            }
          } else if (force) {
            const fallbackCoords = { lat: 16.0544, lng: 108.2022 };
            const coordsStr = JSON.stringify(fallbackCoords);
            setUserLocation(fallbackCoords);
            setIsGpsActive(true);
            setCurrentArea("Vị trí hiện tại");
            try {
              sessionStorage.setItem("ez_gps_coords", coordsStr);
              sessionStorage.setItem("ez_gps_status", "active");
              localStorage.setItem("ez_gps_coords", coordsStr);
              localStorage.setItem("ez_gps_status", "active");
            } catch { }
          }
          console.warn("Lỗi hoặc từ chối GPS:", error.message);
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    }
  };

  // Tự động kiểm tra hoặc hỏi quyền vị trí khi vào app
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedGps =
        sessionStorage.getItem("ez_gps_coords") || localStorage.getItem("ez_gps_coords");
      const gpsStatus =
        sessionStorage.getItem("ez_gps_status") || localStorage.getItem("ez_gps_status");

      if (gpsStatus === "active") {
        if (savedGps) {
          try {
            const coords = JSON.parse(savedGps);
            setUserLocation(coords);
            setIsGpsActive(true);
            setCurrentArea("Vị trí hiện tại");
            return;
          } catch { }
        }
        setIsGpsActive(true);
        setCurrentArea("Vị trí hiện tại");
        requestGpsLocation(true);
        return;
      } else if (gpsStatus === "denied") {
        setIsGpsActive(false);
        setCurrentArea("");
        return;
      }
    }

    // Hỏi quyền vị trí từ trình duyệt
    requestGpsLocation();
  }, []);

  // Lời chào theo thời gian thực (Real-time greeting)
  const [greeting, setGreeting] = useState("Chào bạn,");

  useEffect(() => {
    const updateGreeting = () => {
      const hour = new Date().getHours();
      if (hour >= 5 && hour < 12) {
        setGreeting("Chào buổi sáng,");
      } else if (hour >= 12 && hour < 14) {
        setGreeting("Chào buổi trưa,");
      } else if (hour >= 14 && hour < 18) {
        setGreeting("Chào buổi chiều,");
      } else {
        setGreeting("Chào buổi tối,");
      }
    };

    updateGreeting();
    const interval = setInterval(updateGreeting, 60000);
    return () => clearInterval(interval);
  }, []);

  // Real lots from API with 5s Auto-refresh Polling
  const [lotsList, setLotsList] = useState<Lot[]>(lots);
  useEffect(() => {
    const fetchLots = () => {
      getLotsApi().then((data) => {
        if (data && data.length > 0) {
          setLotsList(data);
        }
      }).catch(() => { });
    };

    fetchLots();
    const timer = setInterval(fetchLots, 5000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") fetchLots();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Filter chips state
  const [activeFilter, setActiveFilter] = useState("");
  const filters = ["Sạc xe điện (EV)", "Có mái che"];

  // Search & Typewriter state
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchHistory, setShowSearchHistory] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const speechRecognitionRef = useRef<any>(null);
  const [sheetContent, setSheetContent] = useState<"none" | "notif" | "area">("none");
  const [currentArea, setCurrentArea] = useState("");
  const [dbReservations, setDbReservations] = useState<any[]>([]);
  const [readNotifIds, setReadNotifIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ezspace_read_notifs");
      if (saved) setReadNotifIds(JSON.parse(saved));
    } catch { }
  }, []);

  useEffect(() => {
    if (!user?.token) {
      setDbReservations([]);
      return;
    }
    let cancelled = false;
    const syncReservations = async () => {
      try {
        const res = await getReservationsApi(user.token!, "all");
        if (!cancelled && res?.success && Array.isArray(res.data)) {
          setDbReservations(res.data);
          // Nếu có đơn vừa bị Backend chuyển sang quá hạn 20 phút mất cọc -> báo ngay trên app
          for (const item of res.data) {
            if (item.status === "forfeited") {
              const toastKey = `ez-forfeit-notified-${item.id}`;
              if (!sessionStorage.getItem(toastKey)) {
                sessionStorage.setItem(toastKey, "1");
                const lotLabel = item.lot_name || findFallbackLot(item.parking_lot_id).name;
                const spotLabel = item.slot_code || "";
                const depAmt = Number(item.deposit_amount || 50000).toLocaleString("vi-VN");
                addToast(
                  `Đơn tại ${lotLabel}${spotLabel ? ` (ô ${spotLabel})` : ""} đã quá hạn 20 phút không đến bãi — tiền cọc ${depAmt}đ đã bị khấu trừ.`,
                  "error"
                );
              }
            }
          }
        }
      } catch { }
    };
    void syncReservations();
    const onFocus = () => {
      if (document.visibilityState === "visible") void syncReservations();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [user?.token, addToast]);

  const notifications = useMemo(() => {
    const items: Array<{ id: string; title: string; desc: string; time: string; tone: "danger" | "success" | "info" | "warning"; href?: string }> = [];
    const seen = new Set<string>();

    const formatRelTime = (raw?: string | number | null) => {
      if (!raw) return "Gần đây";
      const t = new Date(raw).getTime();
      if (!Number.isFinite(t)) return "Gần đây";
      const diffMin = Math.max(0, Math.floor((Date.now() - t) / 60000));
      if (diffMin < 1) return "Vừa xong";
      if (diffMin < 60) return `${diffMin} phút trước`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr} giờ trước`;
      return new Date(t).toLocaleDateString("vi-VN");
    };

    for (const r of dbReservations) {
      const idKey = `db-${r.id}-${r.status}`;
      if (seen.has(idKey)) continue;
      seen.add(idKey);
      const lotLabel = r.lot_name || findFallbackLot(r.parking_lot_id).name;
      const spotLabel = r.slot_code || "";
      const dep = Number(r.deposit_amount || 50000).toLocaleString("vi-VN");
      const timeText = formatRelTime(r.updated_at || r.created_at);

      if (r.status === "forfeited") {
        items.push({
          id: idKey,
          title: "Quá hạn đến bãi — Mất tiền cọc",
          desc: `Đơn EZ-${r.id} tại ${lotLabel} (ô ${spotLabel}) đã quá hạn 20 phút không check-in. Tiền cọc ${dep}đ đã bị khấu trừ và ô đã được mở lại.`,
          time: timeText,
          tone: "danger",
          href: "/lich-su",
        });
      } else if (r.status === "refunded") {
        items.push({
          id: idKey,
          title: "Hoàn cọc về Ví EZ-Space",
          desc: `Đã hoàn ${dep}đ tiền cọc của đơn EZ-${r.id} (${lotLabel} · ô ${spotLabel}) vào Ví EZ-Space của bạn.`,
          time: timeText,
          tone: "success",
          href: "/chi-tiet-quy-tien",
        });
      } else if (r.status === "paid") {
        items.push({
          id: idKey,
          title: "Đặt cọc thành công",
          desc: `Vé QR tại ${lotLabel} (ô ${spotLabel}) đã sẵn sàng. Vui lòng quét QR trong vòng 20 phút kể từ giờ vào.`,
          time: timeText,
          tone: "info",
          href: `/ve/${r.id}`,
        });
      } else if (r.status === "entered") {
        items.push({
          id: idKey,
          title: "Xe đang đỗ trong bãi",
          desc: `Xe của bạn đang đỗ tại ${lotLabel} (ô ${spotLabel}). Nhớ quét QR tại cổng khi rời bãi.`,
          time: timeText,
          tone: "warning",
          href: "/ve-dang-do",
        });
      }
      if (items.length >= 8) break;
    }

    if (items.length === 0) {
      const localList = [activeBooking, ...history].filter(Boolean) as NonNullable<typeof activeBooking>[];
      for (const b of localList.slice(0, 6)) {
        const idKey = `local-${b.id}-${b.status}`;
        if (seen.has(idKey)) continue;
        seen.add(idKey);
        const lotLabel = findFallbackLot(b.lotId).name;
        const timeText = formatRelTime(b.createdAt);
        if (b.status === "forfeited") {
          items.push({
            id: idKey,
            title: "Quá hạn đến bãi — Mất tiền cọc",
            desc: `Đơn tại ${lotLabel} (ô ${b.spotId}) đã quá hạn 20 phút. Tiền cọc 50.000đ đã bị giữ lại.`,
            time: timeText,
            tone: "danger",
            href: "/lich-su",
          });
        } else if (b.status === "refunded") {
          items.push({
            id: idKey,
            title: "Hoàn cọc về Ví EZ-Space",
            desc: `Đã hoàn 50.000đ tiền cọc cho lượt đặt tại ${lotLabel} (ô ${b.spotId}).`,
            time: timeText,
            tone: "success",
            href: "/chi-tiet-quy-tien",
          });
        } else if (b.status === "paid") {
          items.push({
            id: idKey,
            title: "Đặt cọc thành công",
            desc: `Vé QR tại ${lotLabel} (ô ${b.spotId}) đã sẵn sàng để check-in.`,
            time: timeText,
            tone: "info",
            href: `/ve/${b.id}`,
          });
        }
      }
    }

    if (items.length === 0) {
      items.push({
        id: "welcome-ezspace",
        title: "Chào mừng đến với EZ-Space",
        desc: "Chọn bãi đỗ phù hợp trên bản đồ 2D để giữ chỗ trong 10 phút và thanh toán cọc nhanh chóng.",
        time: "Hệ thống",
        tone: "info",
      });
    }

    return items;
  }, [dbReservations, activeBooking, history]);

  const unreadNotifCount = notifications.filter((n) => !readNotifIds.includes(n.id)).length;

  // Handle click outside to close search history
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowSearchHistory(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Web Speech API: Real Voice Recognition
  const handleToggleVoiceSearch = () => {
    if (typeof window === "undefined") return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      addToast("Trình duyệt không hỗ trợ nhận diện giọng nói hoặc chưa bật quyền Micro", "error");
      return;
    }

    if (isListening) {
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.stop();
        } catch { }
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "vi-VN";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        addToast("Đang lắng nghe... Vui lòng nói tên bãi xe hoặc địa điểm", "info");
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0]?.[0]?.transcript || "";
        if (transcript.trim()) {
          setSearchQuery(transcript.trim());
          setShowSearchHistory(false);
          addToast(`Đã nhận diện: "${transcript.trim()}"`, "success");
        }
        setIsListening(false);
      };

      recognition.onerror = (event: any) => {
        console.warn("Speech recognition error:", event.error);
        setIsListening(false);
        if (event.error === "not-allowed" || event.error === "permission-denied") {
          addToast("Vui lòng cấp quyền Microphone trong trình duyệt để thu âm", "error");
        } else if (event.error === "no-speech") {
          addToast("Chưa nghe thấy giọng nói. Vui lòng thử lại gần micro hơn", "info");
        } else {
          addToast(`Lỗi micro: ${event.error}`, "error");
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      speechRecognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      console.error("Lỗi khi mở micro:", err);
      setIsListening(false);
      addToast("Không thể khởi động micro thu âm", "error");
    }
  };

  const searchPhrases = [
    "Bạn muốn đỗ xe ở đâu?...",
    "Bãi đỗ xe Hải Châu...",
    "Bãi đỗ xe Cầu Rồng...",
    "Sân bay Đà Nẵng T1...",
    "Gần tôi (bán kính 1km)...",
  ];
  const [typewriterText, setTypewriterText] = useState("");
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [charIndex, setCharIndex] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);

  // Typewriter effect
  useEffect(() => {
    const currentPhrase = searchPhrases[phraseIndex];
    const typingSpeed = isDeleting ? 45 : 90;

    const timer = setTimeout(() => {
      if (!isDeleting && charIndex < currentPhrase.length) {
        setTypewriterText(currentPhrase.substring(0, charIndex + 1));
        setCharIndex((c) => c + 1);
      } else if (isDeleting && charIndex > 0) {
        setTypewriterText(currentPhrase.substring(0, charIndex - 1));
        setCharIndex((c) => c - 1);
      } else if (!isDeleting && charIndex === currentPhrase.length) {
        setTimeout(() => setIsDeleting(true), 1600);
      } else if (isDeleting && charIndex === 0) {
        setIsDeleting(false);
        setPhraseIndex((p) => (p + 1) % searchPhrases.length);
      }
    }, typingSpeed);

    return () => clearTimeout(timer);
  }, [charIndex, isDeleting, phraseIndex]);

  // Active reservation card demo state: 'ENTERED' | 'HOLDING' | 'PAID'
  const [demoParkingState, setDemoParkingState] = useState<"ENTERED" | "HOLDING" | "PAID">("ENTERED");

  // Determine current effective state (prefer real booking if available)
  const currentParkingState = activeBooking
    ? activeBooking.status === "entered"
      ? "ENTERED"
      : activeBooking.status === "paid"
        ? "PAID"
        : "HOLDING"
    : demoParkingState;

  // Realtime duration clock for ENTERED, HOLDING, and PAID states
  const [now, setNow] = useState(Date.now());
  const [parkedSeconds, setParkedSeconds] = useState(8315); // ~ 2h 18m 35s
  const [demoHoldingSeconds, setDemoHoldingSeconds] = useState(584); // 9m 44s
  const [demoPaidSeconds, setDemoPaidSeconds] = useState(1130); // 18m 50s

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
      setParkedSeconds((s) => s + 1);
      setDemoHoldingSeconds((s) => (s > 0 ? s - 1 : 0));
      setDemoPaidSeconds((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const holdingSeconds = activeBooking?.holdExpiresAt
    ? Math.max(0, Math.ceil((activeBooking.holdExpiresAt - now) / 1000))
    : demoHoldingSeconds;

  const paidSeconds = activeBooking?.arrivalExpiresAt
    ? Math.max(0, Math.ceil((activeBooking.arrivalExpiresAt - now) / 1000))
    : demoPaidSeconds;


  const formatTime = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const formatMinSec = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  // Filter lots based on search query & activeFilter, and compute exact distance from userLocation
  const filteredLots = useMemo(() => {
    let result = lotsList.map((lot) => {
      let distance = lot.distance;
      if (userLocation && lot.latitude && lot.longitude) {
        distance = calculateDistanceKm(userLocation.lat, userLocation.lng, lot.latitude, lot.longitude);
      }
      return {
        ...lot,
        distance,
      };
    });

    if (searchQuery.trim()) {
      const q = normalize(searchQuery.trim());
      result = result.filter(
        (l) =>
          normalize(l.name).includes(q) ||
          normalize(l.district).includes(q) ||
          (l.address && normalize(l.address).includes(q))
      );
    }

    if (activeFilter === "Sạc xe điện (EV)") {
      result = result.filter((l) => l.available.ev > 0 || l.labels.some((lbl) => lbl.toLowerCase().includes("ev")));
    } else if (activeFilter === "Có mái che") {
      result = result.filter((l) => l.labels.some((lbl) => lbl.toLowerCase().includes("mái che")));
    } else {
      // Mặc định: Nếu có GPS, ưu tiên hiển thị bãi gần nhất trước
      if (userLocation) {
        result.sort((a, b) => (a.distance ?? 999) - (b.distance ?? 999));
      }
    }

    return result;
  }, [lotsList, searchQuery, activeFilter, userLocation]);

  // Find lot details if active booking exists
  const bookedLot = activeBooking
    ? lotsList.find((l) => String(l.id).toLowerCase() === String(activeBooking.lotId).toLowerCase())
    : null;
  const bookedLotName = bookedLot?.name || (activeBooking ? "Bãi Hải Châu A" : "Bãi đỗ xe Hải Châu");

  const userName = user?.name || "Minh Trần";
  const userInitials = userName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative w-full h-full min-h-full overflow-hidden flex flex-col bg-[#F1F5F9] text-slate-800 font-sans">

      {/* ================= HEADER ================= */}
      <header className="relative z-30 px-5 pt-2.5 pb-2.5 shrink-0 bg-white border-b border-slate-200/70 flex items-center justify-between">
        {/* User Avatar + Greeting + Location */}
        <div className="flex items-center gap-2.5">
          <div className="relative">
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 via-blue-500 to-sky-400 text-white font-bold text-xs flex items-center justify-center shadow-md shadow-blue-500/25 border-2 border-white ring-1 ring-blue-100 overflow-hidden">
              {user?.avatar ? (
                <img
                  src={user.avatar}
                  alt={userName}
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                userInitials
              )}
            </div>
            <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-white rounded-full" />
          </div>
          <div>
            <p suppressHydrationWarning className="text-[11px] font-medium text-slate-500 leading-none">
              {greeting}
            </p>
            <h2 className="text-[14px] font-extrabold text-slate-900 tracking-tight flex items-center gap-1 mt-0.5">
              {userName} 👋
            </h2>
            <button
              onClick={() => setSheetContent("area")}
              className="flex items-center gap-1 text-[11px] text-blue-600 font-semibold mt-0.5 hover:underline text-left min-h-[16px]"
            >
              <div className="relative flex items-center justify-center">
                <MapPin size={12} className={isGpsActive ? "text-emerald-600" : "text-blue-600"} />
                {isGpsActive && (
                  <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-emerald-500 rounded-full animate-ping" />
                )}
              </div>
              {currentArea ? (
                <>
                  <span className="truncate max-w-[130px]">{currentArea}</span>
                  <ChevronDown size={12} className="shrink-0 text-slate-400" />
                </>
              ) : null}
              {isLocating && <span className="text-[9px] text-slate-400 animate-pulse">(Đang dò...)</span>}
            </button>
          </div>
        </div>

        {/* Notification Bell */}
        <div className="flex items-center gap-2">
          {/* Quick GPS Refresh Pill */}
          <button
            onClick={() => {
              if (isGpsActive) {
                // Tắt GPS nếu người dùng không muốn dùng
                setIsGpsActive(false);
                setUserLocation(null);
                setCurrentArea("");
                try {
                  sessionStorage.setItem("ez_gps_status", "denied");
                  sessionStorage.removeItem("ez_gps_coords");
                  localStorage.setItem("ez_gps_status", "denied");
                  localStorage.removeItem("ez_gps_coords");
                } catch { }
              } else {
                // Yêu cầu bật lại GPS
                requestGpsLocation(true);
              }
            }}
            title={isGpsActive ? "Bấm để tắt GPS" : "Bấm để bật GPS"}
            className={clsx(
              "px-2 py-1 rounded-full text-[10px] font-bold border flex items-center gap-1 transition active:scale-95 cursor-pointer",
              isGpsActive
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 shadow-xs"
                : "bg-white text-slate-600 border-slate-200/80 shadow-xs"
            )}
          >
            <Navigation size={10} className={clsx(isGpsActive ? "text-emerald-600" : "text-slate-500", isLocating && "animate-spin")} />
            <span>{isGpsActive ? "GPS Bật" : "Bật GPS"}</span>
          </button>

          <button
            onClick={() => setSheetContent("notif")}
            type="button"
            className="relative w-9 h-9 rounded-full bg-white border border-slate-200/80 shadow-sm hover:bg-slate-50 active:scale-95 transition flex items-center justify-center text-slate-700"
          >
            <div className="animate-bell-wiggle inline-flex">
              <Bell size={18} />
            </div>
            {unreadNotifCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 bg-rose-500 text-white font-bold text-[9px] rounded-full flex items-center justify-center border-2 border-white">
                {unreadNotifCount > 9 ? "9+" : unreadNotifCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* ================= 3. SCROLLABLE CONTAINER ================= */}
      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 space-y-4 pt-3 pb-6">

        {/* 3.1 SEARCH BAR WITH KEYBOARD INPUT & REAL VOICE RECOGNITION */}
        <div ref={searchContainerRef} className="relative z-30">
          <div className="flex items-center gap-2">
            <div
              onClick={() => searchInputRef.current?.focus()}
              className={clsx(
                "flex-1 flex items-center gap-2.5 bg-white border rounded-[14px] px-3.5 py-2.5 shadow-sm transition-all cursor-text",
                isSearchFocused ? "border-blue-500 ring-2 ring-blue-500/15" : "border-slate-200/90 hover:border-blue-300"
              )}
            >
              <Search size={18} className="text-blue-600 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!showSearchHistory) setShowSearchHistory(true);
                }}
                onFocus={() => {
                  setIsSearchFocused(true);
                  setShowSearchHistory(true);
                }}
                onBlur={() => {
                  setIsSearchFocused(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setShowSearchHistory(false);
                    searchInputRef.current?.blur();
                  }
                }}
                placeholder={isSearchFocused ? "Nhập tên bãi đỗ, đường, địa điểm..." : typewriterText || "Bạn muốn đỗ xe ở đâu?..."}
                className="flex-1 text-xs text-slate-800 font-medium placeholder:text-slate-400 outline-none bg-transparent"
                autoComplete="off"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  className="text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition"
                  title="Xóa tìm kiếm"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Real Voice Search button */}
            <button
              type="button"
              onClick={handleToggleVoiceSearch}
              className={clsx(
                "w-10 h-10 rounded-[14px] border shadow-sm flex items-center justify-center active:scale-95 transition-all shrink-0 cursor-pointer",
                isListening
                  ? "bg-rose-50 border-rose-400 text-rose-600 ring-4 ring-rose-200 animate-pulse"
                  : "bg-white border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-300"
              )}
              title={isListening ? "Đang thu âm... Bấm để dừng" : "Tìm kiếm bằng giọng nói"}
            >
              <Mic size={18} className={isListening ? "animate-bounce text-rose-600" : ""} />
            </button>
          </div>

          {/* Quick Search History Dropdown Popover */}
          {showSearchHistory && (
            <div className="absolute top-12 left-0 right-0 bg-white rounded-2xl shadow-xl border border-slate-100 p-3 z-50 animate-fade-up">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 text-[11px] font-bold text-slate-500">
                <span>{searchQuery.trim() ? "Kết quả gợi ý nhanh" : "Gợi ý & Tìm kiếm gần đây"}</span>
                <button
                  type="button"
                  onClick={() => setShowSearchHistory(false)}
                  className="text-blue-600 hover:underline cursor-pointer"
                >
                  Đóng
                </button>
              </div>
              <div className="space-y-1 mt-2 max-h-52 overflow-y-auto no-scrollbar">
                {(searchQuery.trim()
                  ? lotsList
                    .filter((l) =>
                      normalize(l.name).includes(normalize(searchQuery.trim())) ||
                      normalize(l.district).includes(normalize(searchQuery.trim())) ||
                      (l.address && normalize(l.address).includes(normalize(searchQuery.trim())))
                    )
                    .slice(0, 5)
                    .map((lot) => lot.name)
                  : [
                    "Bãi Hải Châu A",
                    "Bãi Cầu Rồng",
                    "Sân bay Đà Nẵng T1",
                    "15 Lê Duẩn, Hải Châu",
                    "Đường Trần Hưng Đạo, Sơn Trà",
                  ]
                ).map((item, idx) => (
                  <div
                    key={idx}
                    onClick={() => {
                      setSearchQuery(item);
                      setShowSearchHistory(false);
                    }}
                    className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer transition"
                  >
                    <div className="flex items-center gap-2">
                      <Clock size={14} className="text-slate-400" />
                      <span>{item}</span>
                    </div>
                    <ArrowUpLeft size={14} className="text-slate-300" />
                  </div>
                ))}
                {searchQuery.trim() &&
                  lotsList.filter((l) =>
                    normalize(l.name).includes(normalize(searchQuery.trim())) ||
                    normalize(l.district).includes(normalize(searchQuery.trim())) ||
                    (l.address && normalize(l.address).includes(normalize(searchQuery.trim())))
                  ).length === 0 && (
                    <p className="text-[11px] text-slate-400 py-2 text-center">
                      Không tìm thấy bãi đỗ phù hợp với từ khóa
                    </p>
                  )}
              </div>
            </div>
          )}
        </div>


        {/* 3.3 CARD ĐẶT CHỖ HIỆN TẠI (ACTIVE RESERVATION CARD) - CHỈ HIỆN KHI CÓ ĐƠN THỰC TẾ */}
        {activeBooking && (
          <div className="bg-white rounded-[22px] border border-slate-200/90 p-3.5 shadow-sm relative overflow-hidden">
            {/* Header Status Badge */}
            <div className="flex items-center justify-between pb-2 mb-3 border-b border-slate-100">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Đơn đặt chỗ đang hoạt động
              </span>
              <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                Mã: {activeBooking.id}
              </span>
            </div>

            {/* --- STATE 1: ĐANG ĐỖ (ENTERED) --- */}
            {currentParkingState === "ENTERED" && (
              <div className="space-y-3 animate-fade-up">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Đang đỗ xe • Bãi {activeBooking?.spotId || "A1"}
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900 mt-1.5">{bookedLotName}</h3>
                    <p className="text-[11px] text-slate-500">Vào bãi lúc 07:22 • Cổng chính</p>
                  </div>

                  {/* Circular visual progress 62% */}
                  <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
                    <svg className="w-14 h-14 -rotate-90" viewBox="0 0 36 36">
                      <path
                        className="text-slate-100"
                        strokeWidth="3.5"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                      <path
                        className="text-emerald-500"
                        strokeDasharray="62, 100"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        stroke="currentColor"
                        fill="none"
                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      />
                    </svg>
                    <div className="absolute flex flex-col items-center">
                      <span className="text-[11px] font-black text-slate-800">62%</span>
                      <span className="text-[8px] text-slate-400 leading-none">gói 4h</span>
                    </div>
                  </div>
                </div>

                {/* Slot Details Box */}
                <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 border border-slate-100 text-center">
                  <div>
                    <p className="text-[10px] text-slate-400 font-semibold">Biển số</p>
                    <p className="text-xs font-black text-blue-900 font-mono mt-0.5">{activeVehicle.plate}</p>
                  </div>
                  <div className="border-x border-slate-200">
                    <p className="text-[10px] text-slate-400 font-semibold">Ô đỗ xe</p>
                    <p className="text-xs font-black text-emerald-600 mt-0.5">{activeBooking?.spotId || "A1 - 04"}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-400 font-semibold">Tạm tính</p>
                    <p className="text-xs font-black text-slate-800 mt-0.5">35.000đ</p>
                  </div>
                </div>

                {/* Realtime Live Timer Counter */}
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium">
                    <Clock size={14} className="text-blue-600" />
                    <span>Thời gian đỗ:</span>
                  </div>
                  <div className="font-mono text-sm font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                    {formatTime(parkedSeconds)}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    onClick={() => addToast("Đã chọn gia hạn thêm 2 giờ (+30.000đ)", "success")}
                    className="py-2.5 px-3 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <PlusCircle size={14} />
                    + Gia hạn thêm
                  </button>
                  <button
                    onClick={() => addToast(`Đang bật dẫn đường tới ô ${activeBooking?.spotId || "A1-04"}`, "info")}
                    className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/25 flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <Navigation size={14} />
                    Dẫn đường xe
                  </button>
                </div>
              </div>
            )}

            {/* --- STATE 2: ĐANG GIỮ CHỖ (HOLDING) --- */}
            {currentParkingState === "HOLDING" && (
              <div className="space-y-3 animate-fade-up border-l-4 border-amber-400 pl-2">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-bold">
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                      Đang giữ chỗ trước (Tối đa 15p)
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900 mt-1.5">{bookedLotName}</h3>
                    <p className="text-[11px] text-slate-500">
                      Giữ chỗ ô: <strong className="text-slate-800">{activeBooking?.spotId || "A1-02"}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 font-semibold block">Hết hạn sau</span>
                    <span className="font-mono text-base font-extrabold text-amber-600">
                      {formatMinSec(holdingSeconds)}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-600 bg-amber-50/60 p-2 rounded-lg border border-amber-100">
                  ⚠️ Vui lòng đến bãi đỗ trước khi hết thời gian giữ chỗ để không bị hủy lượt.
                </p>

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    onClick={() => {
                      cancelBooking();
                      setDemoParkingState("ENTERED");
                      addToast("Đã hủy giữ chỗ thành công", "info");
                    }}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-rose-600 font-bold text-xs transition active:scale-95"
                  >
                    Hủy giữ chỗ
                  </button>
                  <Link
                    href={activeBooking ? `/dat-cho/${activeBooking.spotId}` : `/bai/${lotsList[0]?.id || "hai-chau-a"}`}
                    className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <CreditCard size={14} />
                    Thanh toán cọc (50k)
                  </Link>
                </div>
              </div>
            )}

            {/* --- STATE 3: ĐÃ THANH TOÁN (PAID) --- */}
            {currentParkingState === "PAID" && (
              <div className="space-y-3 animate-fade-up border-l-4 border-blue-500 pl-2">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-bold">
                      <CheckCircle size={12} className="text-blue-600" />
                      Chờ đến bãi • Đã thanh toán
                    </div>
                    <h3 className="font-extrabold text-sm text-slate-900 mt-1.5">{bookedLotName}</h3>
                    <p className="text-[11px] text-slate-500">
                      Mã ô đỗ định danh: <strong className="text-blue-600">{activeBooking?.spotId || "B2-07"}</strong>
                    </p>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 font-semibold block">Hạn đến bãi</span>
                    <span className="font-mono text-base font-extrabold text-blue-600">
                      {formatMinSec(paidSeconds)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between bg-blue-50 p-2.5 rounded-xl border border-blue-100">
                  <div className="flex items-center gap-2">
                    <Camera size={16} className="text-blue-600" />
                    <span className="text-xs text-slate-700 font-medium">
                      Camera AI đã nhận dạng biển <strong>{activeVehicle.plate}</strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    onClick={() => {
                      const bookedLot =
                        lotsList.find((l) => String(l.id) === String(activeBooking?.lotId)) ||
                        findFallbackLot(activeBooking?.lotId);
                      const query = encodeURIComponent(`${bookedLot.name}, ${bookedLot.address}`);
                      const url = `https://www.google.com/maps/dir/?api=1&destination=${query}&travelmode=driving`;
                      window.open(url, "_blank");
                    }}
                    className="py-2.5 px-3 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 text-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <Navigation size={14} />
                    Dẫn đường
                  </button>
                  <Link
                    href={activeBooking ? `/ve/${activeBooking.id}` : "/lich-su"}
                    className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/25 flex items-center justify-center gap-1.5 transition active:scale-95"
                  >
                    <QrCode size={14} />
                    Xem vé QR
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3.4 TRUY CẬP NHANH (QUICK ACTIONS 4 BUTTONS) */}
        <div>
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 px-1">Truy cập nhanh</h3>
          <div className="grid grid-cols-4 gap-2.5">
            {/* 1. Chỉnh sửa hồ sơ */}
            <Link
              href="/ho-so?edit=1"
              className="p-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex flex-col items-center justify-center gap-1.5 hover:border-blue-300 hover:bg-blue-50/30 active:scale-95 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <UserPen size={20} />
              </div>
              <span className="text-[11px] font-bold text-slate-700 text-center leading-tight">Sửa hồ sơ</span>
            </Link>

            {/* 2. Xe của tôi */}
            <Link
              href="/xe-cua-toi"
              className="p-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex flex-col items-center justify-center gap-1.5 hover:border-blue-300 hover:bg-blue-50/30 active:scale-95 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                <Car size={20} />
              </div>
              <span className="text-[11px] font-bold text-slate-700">Xe của tôi</span>
            </Link>

            {/* 3. Ưu đãi */}
            <Link
              href="/uu-dai"
              className="p-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex flex-col items-center justify-center gap-1.5 hover:border-amber-300 hover:bg-amber-50/20 active:scale-95 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <BadgePercent size={20} />
              </div>
              <span className="text-[11px] font-bold text-slate-700">Ưu đãi</span>
            </Link>

            {/* 4. Phương thức thanh toán */}
            <Link
              href="/phuong-thuc-thanh-toan"
              className="p-2.5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex flex-col items-center justify-center gap-1.5 hover:border-blue-300 hover:bg-blue-50/30 active:scale-95 transition"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CreditCard size={20} />
              </div>
              <span className="text-[11px] font-bold text-slate-700 text-center leading-tight">Thanh toán</span>
            </Link>
          </div>
        </div>

        {/* 3.5 BÃI ĐỖ GẦN BẠN (NEARBY PARKING LOTS VERTICAL LIST) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">Bãi đỗ gần bạn</h3>
          </div>

          {/* Horizontal Scrollable Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
            {filters.map((chip) => {
              const isActive = activeFilter === chip;
              return (
                <button
                  key={chip}
                  onClick={() => setActiveFilter(isActive ? "" : chip)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 ${isActive
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-500/25 scale-[1.02]"
                    : "bg-white text-slate-600 border border-slate-200/90 hover:bg-slate-50"
                    }`}
                >
                  {chip === "Sạc xe điện (EV)" && (
                    <Zap size={13} className={isActive ? "text-amber-300" : "text-emerald-500"} />
                  )}
                  {chip === "Có mái che" && <Umbrella size={13} />}
                  <span>{chip}</span>
                </button>
              );
            })}
          </div>

          {/* Vertical Stack Cards */}
          <div className="flex flex-col gap-3 pb-2">
            {filteredLots.map((lot) => {
              const availableCount = lot.available?.total ?? 0;
              const isFull = availableCount === 0;
              const activeRate = getCurrentLotRate(lot.id, lot.price);

              return (
                <div
                  key={lot.id}
                  className={clsx(
                    "w-full bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-sm flex flex-col justify-between transition-transform active:scale-[0.99]",
                    isFull && "opacity-75"
                  )}
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <span
                        className={clsx(
                          "px-2.5 py-0.5 rounded-full text-[10px] font-bold border flex items-center gap-1",
                          isFull
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : availableCount <= 3
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                        )}
                      >
                        <span
                          className={clsx(
                            "w-1.5 h-1.5 rounded-full",
                            isFull ? "bg-rose-500" : availableCount <= 3 ? "bg-amber-500" : "bg-emerald-500"
                          )}
                        />
                        {isFull ? "Đã đỗ đầy" : `${availableCount} chỗ trống`}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-blue-700">
                          {activeRate.rate.toLocaleString("vi-VN")}đ
                          <span className="text-[10px] font-normal text-slate-400 ml-0.5">/h</span>
                        </span>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const fav = isLotFav(lot.id);
                            toggleFavoriteLot(lot.id);
                            addToast(fav ? `Đã bỏ ${lot.name} khỏi danh sách yêu thích` : `Đã thêm ${lot.name} vào bãi đỗ yêu thích`, "success");
                          }}
                          className="p-1 rounded-full hover:bg-slate-100 text-slate-400 active:scale-90 transition-transform cursor-pointer"
                          aria-label="Yêu thích"
                        >
                          <Heart size={16} className={isLotFav(lot.id) ? "text-rose-500 fill-rose-500" : "text-slate-300"} />
                        </button>
                      </div>
                    </div>

                    <h4 className="font-extrabold text-sm text-slate-800 mt-2 line-clamp-1">{lot.name}</h4>
                    <p className="text-[11px] text-blue-700 font-bold mt-0.5 flex items-center gap-1">
                      <Navigation2 size={12} className="text-blue-500 shrink-0" />
                      <span>
                        {lot.distance !== undefined
                          ? `${lot.distance} km • ${Math.max(1, Math.round(lot.distance * 3))} phút di chuyển`
                          : "0.4 km • 3 phút di chuyển"}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate flex items-center gap-1">
                      <MapPin size={11} className="text-slate-400 shrink-0" />
                      <span className="truncate">{lot.address || `${lot.district}, Đà Nẵng`}</span>
                    </p>

                    {/* Interactive 8-Slot LED Matrix Replica */}
                    {(() => {
                      const activeSlotsTotal = availableCount + (lot.holding ?? 0) + (lot.occupied ?? 0);
                      const previewGreenCount = isFull
                        ? 0
                        : activeSlotsTotal > 8
                          ? Math.min(8, Math.max(1, Math.round((availableCount / activeSlotsTotal) * 8)))
                          : Math.min(8, availableCount);
                      return (
                        <div className="mt-2.5 p-2 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="text-[9px] font-bold text-slate-400 mb-1.5 flex items-center justify-between">
                            <span>SƠ ĐỒ TRỰC QUAN</span>
                            <span className={isFull ? "text-rose-600" : "text-emerald-600"}>
                              {isFull ? "HẾT CHỖ" : `${previewGreenCount}/8 TRỐNG`}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            {["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4"].map((code, idx) => {
                              const isOccupied = isFull || idx >= previewGreenCount;
                              return (
                                <div
                                  key={code}
                                  className={clsx(
                                    "h-5 rounded-md border text-[9px] font-bold flex items-center justify-center",
                                    isOccupied
                                      ? "border-rose-400 bg-rose-100 text-rose-700"
                                      : "border-emerald-500 bg-emerald-100 text-emerald-700"
                                  )}
                                >
                                  {code}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <Link
                    href={`/bai/${lot.id}`}
                    className={clsx(
                      "w-full mt-3 py-2.5 rounded-xl text-center font-bold text-xs shadow-xs active:scale-95 transition block cursor-pointer",
                      isFull
                        ? "bg-slate-100 hover:bg-slate-200 text-slate-600"
                        : "bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/20"
                    )}
                  >
                    {isFull ? "Báo khi có chỗ" : "Đặt chỗ ngay"}
                  </Link>
                </div>
              );
            })}
          </div>
        </div>

      </main>

      {/* ================= 4. AI ASSISTANT FLOATING ACTION BUTTON (FAB) ================= */}
      <div className="fixed bottom-24 left-1/2 -translate-x-1/2 w-full max-w-[430px] pointer-events-none z-40 px-4 flex justify-end">
        {/* Glowing Breath FAB -> Click goes directly to AI Chat */}
        <button
          onClick={() => router.push("/ai")}
          className="pointer-events-auto w-14 h-14 rounded-full bg-gradient-to-tr from-blue-600 to-blue-700 text-white flex items-center justify-center animate-glow-breath active:scale-90 transition-transform cursor-pointer border-2 border-white shadow-xl shadow-blue-600/40"
          title="Chat với trợ lý ảo AI EZ-Space"
          aria-label="Mở Trợ lý AI"
        >
          <Bot size={28} className="animate-pulse" />
        </button>
      </div>

      {/* ================= 5. BOTTOM SHEETS / MODALS ================= */}
      {/* Notifications BottomSheet */}
      <BottomSheet isOpen={sheetContent === "notif"} onClose={() => setSheetContent("none")} title="Thông báo hệ thống">
        <div className="space-y-3">
          {notifications.map((item) => {
            const toneStyle =
              item.tone === "danger"
                ? "bg-rose-100 text-rose-600"
                : item.tone === "success"
                  ? "bg-emerald-100 text-emerald-600"
                  : item.tone === "warning"
                    ? "bg-amber-100 text-amber-600"
                    : "bg-blue-100 text-blue-600";
            const card = (
              <div className="flex gap-3 items-start p-3.5 bg-slate-50 rounded-2xl border border-slate-100 hover:bg-slate-100/70 transition">
                <div className={clsx("w-9 h-9 rounded-full flex items-center justify-center shrink-0", toneStyle)}>
                  <Bell size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-slate-900 text-xs mb-0.5">{item.title}</h4>
                  <p className="text-[11px] text-slate-500 mb-1 leading-relaxed">{item.desc}</p>
                  <span className="text-[9px] font-bold text-slate-400">{item.time}</span>
                </div>
              </div>
            );
            return item.href ? (
              <Link key={item.id} href={item.href} onClick={() => setSheetContent("none")} className="block">
                {card}
              </Link>
            ) : (
              <div key={item.id}>{card}</div>
            );
          })}
          <button
            onClick={() => {
              const allIds = notifications.map((n) => n.id);
              setReadNotifIds(allIds);
              try {
                localStorage.setItem("ezspace_read_notifs", JSON.stringify(allIds));
              } catch { }
              setSheetContent("none");
              addToast("Đã đánh dấu đọc tất cả thông báo", "success");
            }}
            className="w-full bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-3.5 rounded-2xl mt-3 active:scale-95 transition"
          >
            Đánh dấu đã đọc tất cả
          </button>
        </div>
      </BottomSheet>

      {/* Area Selector BottomSheet */}
      <BottomSheet isOpen={sheetContent === "area"} onClose={() => setSheetContent("none")} title="Chọn khu vực đỗ xe">
        <div className="space-y-2">
          {/* Nút định vị GPS trực tiếp */}
          <button
            onClick={() => {
              requestGpsLocation(true);
              setSheetContent("none");
            }}
            className="w-full text-left px-4 py-3.5 rounded-2xl font-bold transition-all active:scale-95 flex items-center justify-between bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-md shadow-blue-500/25"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center">
                <Navigation size={16} className={isLocating ? "animate-spin" : ""} />
              </div>
              <div>
                <p className="text-xs font-black">Vị trí GPS hiện tại</p>
                <p className="text-[10px] text-blue-100 font-medium">Tự động tìm bãi gần bạn nhất</p>
              </div>
            </div>
            <span className="text-xs bg-white/20 px-2 py-0.5 rounded-md">Bật ngay</span>
          </button>
        </div>
      </BottomSheet>

    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense fallback={<div className="h-full bg-[#F1F5F9]" />}>
      <ExploreContent />
    </Suspense>
  );
}
