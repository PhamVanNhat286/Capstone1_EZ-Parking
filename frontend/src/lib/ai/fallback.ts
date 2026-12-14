import { lots as mockLots, Lot } from "../mock/lots";
import { getCurrentLotRate } from "../pricing";

type AIResponse = {
  text: string;
  cards?: { lotId: string; reason: string; tab?: string }[];
  chips?: string[];
};

const normalize = (str: string) =>
  str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export const getFallbackResponse = (
  query: string,
  userLocation?: { latitude: number; longitude: number },
  liveLots?: Lot[]
): AIResponse => {
  const sourceLots = liveLots && liveLots.length > 0 ? liveLots : mockLots;
  const norm = normalize(query);

  // Rules
  const hasParkingIntent =
    /bai|do xe|do o dau|cho trong|gia|ngan sach|duoi|toi da|re|gan|suv|ev|sedan|san bay|sac|trong|gio|tieng|\d+\s*(k|000|ngan|nghin|d|dong|vnd)\b/.test(
      norm
    );
  const isGreeting = !hasParkingIntent && /\b(chao|xin chao|hi|hello|hey)\b/.test(norm);
  const isThanks = !hasParkingIntent && /\b(cam on|thanks|thank you)\b/.test(norm);
  const isPolicy = /coc|hoan tien|huy|thanh toan/.test(norm);
  const isSUV = /\bsuv\b/.test(norm);
  const isEV = /\bev\b|sac|xe dien/.test(norm);
  const isSedan = /\bsedan\b/.test(norm);
  const isAirport = /san bay/.test(norm);
  const isCheap = /\bre\b|re nhat|gia re|tiet kiem/.test(norm);
  const isNear = /\b(gan|quanh day|vi tri)\b/.test(norm);
  const hasNamedPlace = /hai chau|le duan|cau rong|son tra|tran hung dao|san bay|ga t1|cho con|thanh khe|ngu hanh son|lien chieu|vincom|song han|my khe/.test(norm);
  const isEmpty = /trong|cho|vang/.test(norm);

  // Extract requested duration: "1 gio", "2h", "3 tieng"
  const durationMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*(gio|tieng|h\b)/);
  const requestedHours = durationMatch
    ? Math.max(1, Math.ceil(parseFloat(durationMatch[1].replace(",", "."))))
    : 1;

  // Extract budget: "duoi 30k", "ngan sach cua toi con 20k", "ngan sach co 20k", "tam 20k", "20.000d", "20k"
  const budgetMatch =
    norm.match(/(?:duoi|toi da|khong qua|<=|ngan sach(?:\s+\w+){0,4}|tam|khoang|con|co)\s*(\d+(?:[.,]\d+)?)\s*(k|ngan|nghin|tr|trieu|d|dong|vnd)?\b/) ||
    norm.match(/\b(\d+(?:[.,]\d+)?)\s*(k|ngan|nghin|d|dong|vnd)\b/);
  let budget = Infinity;
  if (budgetMatch) {
    const rawNum = budgetMatch[1];
    const unit = (budgetMatch[2] || "").trim();
    let num = rawNum.includes(".") && rawNum.split(".")[1]?.length === 3
      ? parseInt(rawNum.replace(/\./g, ""), 10)
      : parseFloat(rawNum.replace(",", "."));
    if (unit === "tr" || unit === "trieu") num *= 1_000_000;
    else if (unit === "k" || unit === "ngan" || unit === "nghin" || (num < 1000 && !unit)) num *= 1000;
    if (Number.isFinite(num) && num > 0) {
      budget = Math.round(num);
    }
  }

  // Handle conversational
  if (isGreeting) {
    return {
      text: "Chào bạn! Mình có thể giúp gì cho việc đỗ xe của bạn hôm nay?",
      chips: ["Tìm bãi gần nhất", "Chính sách hoàn cọc"]
    };
  }
  if (isThanks) {
    return {
      text: "Không có gì! Chúc bạn một ngày tốt lành. Cần gì cứ gọi mình nhé.",
      chips: ["Tìm bãi xe", "Về trang chủ"]
    };
  }
  if (isPolicy) {
    return {
      text: "Theo quy định của EZ-Space, bạn cần đặt cọc 50.000 ₫ để giữ chỗ trong 10 phút. Bạn phải đến bãi trong vòng 20 phút. Bạn sẽ được hoàn 100% tiền cọc nếu hủy trong 5 phút đầu tiên.",
      chips: ["Tìm bãi đỗ", "Xem sơ đồ bãi"]
    };
  }
  if (!userLocation && isNear && !hasNamedPlace) {
    return {
      text: "Bạn chưa bật định vị GPS nên mình chưa xác định được vị trí hiện tại của bạn. Vui lòng bật GPS (bấm biểu tượng 📍 trên thanh chat) để mình tìm bãi đỗ xe gần bạn nhất nhé!",
      cards: [],
      chips: []
    };
  }

  // Determine filtering
  let filtered = sourceLots
    .filter((l) => (l.available?.total ?? 0) > 0)
    .map((l) => {
      let dist = l.distance;
      if (userLocation && l.latitude && l.longitude) {
        dist = calculateDistance(userLocation.latitude, userLocation.longitude, l.latitude, l.longitude);
      }
      const activeRate = getCurrentLotRate(l.id, l.price).rate;
      return { ...l, distance: dist, activeRate };
    });

  if (isSUV) filtered = filtered.filter((l) => (l.available?.suv ?? 0) > 0);
  if (isEV) filtered = filtered.filter((l) => (l.available?.ev ?? 0) > 0);
  if (isSedan && !isSUV && !isEV) filtered = filtered.filter((l) => (l.available?.sedan ?? 0) > 0);
  if (isAirport) {
    filtered = filtered.filter(
      (l) =>
        normalize(l.name).includes("san bay") ||
        normalize(l.address || "").includes("san bay") ||
        normalize(l.district || "").includes("san bay")
    );
  } else if (hasNamedPlace) {
    const placeMatches = filtered.filter((l) => {
      const hay = normalize(`${l.name} ${l.address || ""} ${l.district || ""}`);
      if (/cau rong|son tra|tran hung dao/.test(norm) && /cau rong|son tra|tran hung dao/.test(hay)) return true;
      if (/hai chau|le duan/.test(norm) && /hai chau|le duan/.test(hay)) return true;
      if (/san bay|ga t1/.test(norm) && /san bay|ga t1/.test(hay)) return true;
      return hay.split(/\s+/).some((w) => w.length >= 4 && norm.includes(w));
    });
    if (placeMatches.length > 0) {
      filtered = placeMatches;
    }
  }

  if (budget < Infinity) {
    filtered = filtered.filter((l) => l.activeRate * requestedHours <= budget);
  }

  // Sorting
  if (isCheap || budget < Infinity) {
    filtered.sort((a, b) => a.activeRate - b.activeRate || (a.distance ?? 999) - (b.distance ?? 999));
  } else if (isNear || userLocation) {
    filtered.sort((a, b) => (a.distance ?? 999) - (b.distance ?? 999));
  }

  // Results
  if (filtered.length > 0) {
    const lot = filtered[0];
    const distText = lot.distance !== undefined ? ` (cách bạn ~${lot.distance} km)` : "";
    let reason = "Bãi đỗ phù hợp nhất với yêu cầu của bạn.";
    if (isCheap) reason = "Bãi đỗ rẻ nhất có chỗ trống.";
    else if (isNear) reason = `Bãi đỗ gần bạn nhất hiện tại${distText}.`;
    else if (isAirport) reason = "Bãi đỗ sân bay có chỗ trống.";

    if (budget < Infinity) {
      const estTotal = lot.activeRate * requestedHours;
      reason =
        requestedHours > 1
          ? `Phù hợp ngân sách ${budget.toLocaleString("vi-VN")}đ (~${estTotal.toLocaleString("vi-VN")}đ cho ${requestedHours} giờ).`
          : `Phù hợp ngân sách ${budget.toLocaleString("vi-VN")}đ (${lot.activeRate.toLocaleString("vi-VN")}đ/giờ).`;
    }

    let tab = "Tất cả";
    if (isSUV) tab = "SUV";
    else if (isEV) tab = "EV";
    else if (isSedan) tab = "Sedan";

    const topMatches = budget < Infinity ? filtered.slice(0, 3) : [lot];
    const cards = topMatches.map((item, idx) => ({
      lotId: item.id,
      reason:
        idx === 0
          ? reason
          : `${item.activeRate.toLocaleString("vi-VN")}đ/giờ · còn ${item.available.total} chỗ trống.`,
      tab,
    }));

    const text =
      budget < Infinity
        ? `Với ngân sách ${budget.toLocaleString("vi-VN")}đ${requestedHours > 1 ? ` cho ${requestedHours} giờ` : "/giờ"}, mình tìm thấy ${topMatches.length} bãi phù hợp nhất. Gợi ý hàng đầu là **${lot.name}**${distText} với giá ${lot.activeRate.toLocaleString("vi-VN")}đ/giờ (còn ${lot.available.total} chỗ trống).`
        : `Mình tìm thấy bãi đỗ phù hợp cho bạn. ${lot.name}${distText} hiện đang có ${lot.available.total} chỗ trống, giá ${lot.activeRate.toLocaleString("vi-VN")}đ/giờ.`;

    return {
      text,
      cards,
      chips: ["Xem bãi khác", "Hỏi về hoàn cọc"]
    };
  }

  if (budget < Infinity) {
    return {
      text: `Hiện không có bãi nào có tổng phí trong ngân sách ${budget.toLocaleString("vi-VN")}đ${requestedHours > 1 ? ` cho ${requestedHours} giờ` : "/giờ"}. Các bãi hiện có giá từ ${Math.min(...sourceLots.map((l) => getCurrentLotRate(l.id, l.price).rate)).toLocaleString("vi-VN")}đ/giờ.`,
      chips: ["Bãi giá rẻ nhất", "Xem tất cả bãi"]
    };
  }

  return {
    text: "Rất tiếc, mình không tìm thấy bãi đỗ nào khớp hoàn toàn với yêu cầu của bạn lúc này. Bạn thử tìm kiếm với tiêu chí khác xem sao nhé!",
    chips: ["Xem tất cả bãi", "Bãi còn chỗ"]
  };
};
