import { lots as mockLots, Lot } from "../mock/lots";
import { getCurrentLotRate } from "../pricing";

type AIResponse = {
  text: string;
  cards?: { lotId: string; reason: string; tab?: string }[];
  chips?: string[];
};

const normalize = (str: string) =>
  str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();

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
  const norm = normalize(query).trim();

  // 1. Account / Profile / App-management intents (KHÔNG trả về thẻ bãi đỗ xe)
  const isProfileQuestion =
    /ho so|chinh sua thong tin|sua ten|doi ten|doi so dien thoai|doi sdt|avatar|anh dai dien|doi mat khau|quen mat khau|xoa tai khoan|tai khoan/.test(
      norm
    );
  const isVehicleManageQuestion =
    /them xe|xoa xe|sua xe|doi bien so|xe cua toi|quan ly xe|dang ky xe/.test(norm);
  const isWalletManageQuestion =
    /nap tien|rut tien|so du|quy tien|vi ez|tai khoan ngan hang|phuong thuc thanh toan|lien ket ngan hang/.test(
      norm
    );
  const isTicketOrHistoryQuestion =
    /ve qr|xem ve|ve dang do|lich su do|lich su dat|ma uu dai|voucher|khuyen mai/.test(norm);
  const isPolicy = /coc|hoan tien|huy cho|huy dat|quy dinh|chinh sach/.test(norm);

  // 2. Parking search intents
  const isSUV = /\bsuv\b/.test(norm);
  const isEV = /\bev\b|tram sac|sac dien|xe dien|\bsac\b/.test(norm);
  const isSedan = /\bsedan\b/.test(norm);
  const isAirport = /san bay|ga t1/.test(norm);
  const isCheap = /\bre\b|re nhat|gia re|tiet kiem/.test(norm);
  const isNear = /\b(gan|quanh day|vi tri)\b/.test(norm);
  const hasNamedPlace =
    /hai chau|le duan|cau rong|son tra|tran hung dao|san bay|ga t1|cho con|thanh khe|ngu hanh son|lien chieu|vincom|song han|my khe/.test(
      norm
    );
  const isEmpty = /cho trong|con cho|\btrong\b|\bvang\b/.test(norm);
  const asksParking =
    /bai do|bai xe|\bbai\b|do xe|do o dau|gui xe|tim cho|dat cho|giu cho|bang gia|gia do|gia ve|ngan sach|bao nhieu tien/.test(
      norm
    ) ||
    isSUV ||
    isEV ||
    isSedan ||
    isAirport ||
    isCheap ||
    isNear ||
    hasNamedPlace ||
    isEmpty;

  // Extract requested duration: "1 gio", "2h", "3 tieng"
  const durationMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*(gio|tieng|h\b)/);
  const requestedHours = durationMatch
    ? Math.max(1, Math.ceil(parseFloat(durationMatch[1].replace(",", "."))))
    : 1;

  // Extract budget: "duoi 30k", "ngan sach cua toi con 20k", "ngan sach co 20k", "tam 20k", "20.000d", "20k"
  const budgetMatch =
    norm.match(
      /(?:duoi|toi da|khong qua|<=|ngan sach(?:\s+\w+){0,4}|tam|khoang|con|co)\s*(\d+(?:[.,]\d+)?)\s*(k|ngan|nghin|tr|trieu|d|dong|vnd)?\b/
    ) || norm.match(/\b(\d+(?:[.,]\d+)?)\s*(k|ngan|nghin|d|dong|vnd)\b/);
  let budget = Infinity;
  if (budgetMatch) {
    const rawNum = budgetMatch[1];
    const unit = (budgetMatch[2] || "").trim();
    let num =
      rawNum.includes(".") && rawNum.split(".")[1]?.length === 3
        ? parseInt(rawNum.replace(/\./g, ""), 10)
        : parseFloat(rawNum.replace(",", "."));
    if (unit === "tr" || unit === "trieu") num *= 1_000_000;
    else if (unit === "k" || unit === "ngan" || unit === "nghin" || (num < 1000 && !unit)) num *= 1000;
    if (Number.isFinite(num) && num > 0) {
      budget = Math.round(num);
    }
  }

  const hasParkingIntent = asksParking || budget < Infinity;
  const isGreeting = !hasParkingIntent && /\b(chao|xin chao|hi|hello|hey)\b/.test(norm);
  const isThanks = !hasParkingIntent && /\b(cam on|thanks|thank you)\b/.test(norm);

  // Handle non-parking / account / app help intents FIRST (cards: [])
  if (isProfileQuestion) {
    return {
      text: "Mình là trợ lý AI nên không thể trực tiếp chỉnh sửa hồ sơ giúp bạn. Để cập nhật họ tên, số điện thoại hoặc ảnh đại diện, bạn hãy vào tab **Hồ sơ** (góc dưới bên phải) → bấm **Chỉnh sửa hồ sơ** nhé! Nếu cần đổi mật khẩu, bạn dùng chức năng **Quên mật khẩu?** tại màn hình đăng nhập.",
      cards: [],
      chips: ["Tìm bãi gần nhất", "Chính sách hoàn cọc"],
    };
  }
  if (isVehicleManageQuestion) {
    return {
      text: "Mình không thể tự thêm hoặc sửa xe giúp bạn. Bạn vào tab **Hồ sơ → Xe của tôi** để thêm mới, đổi biển số, xóa xe hoặc đặt xe mặc định nhé!",
      cards: [],
      chips: ["Tìm bãi có sạc EV", "Tìm bãi cho xe SUV"],
    };
  }
  if (isWalletManageQuestion) {
    return {
      text: "Để quản lý ví và ngân hàng, bạn vào tab **Hồ sơ**: chọn **Chi tiết quỹ tiền** (xem số dư / nạp tiền), **Rút tiền** (rút về tài khoản ngân hàng) hoặc **Phương thức thanh toán** (thêm/xóa tài khoản ngân hàng).",
      cards: [],
      chips: ["Chính sách hoàn cọc", "Tìm bãi giá rẻ nhất"],
    };
  }
  if (isTicketOrHistoryQuestion) {
    return {
      text: "Bạn có thể xem vé QR đang hoạt động tại tab **Vé đang đỗ**, tra cứu các lượt đỗ trước tại **Lịch sử đỗ xe**, và xem mã giảm giá tại **Hồ sơ → Ưu đãi** nhé!",
      cards: [],
      chips: ["Tìm bãi gần nhất", "Chính sách hoàn cọc"],
    };
  }
  if (isGreeting) {
    return {
      text: "Chào bạn! Mình là trợ lý AI của EZ-Space. Mình có thể giúp bạn tìm bãi đỗ gần nhất, lọc theo giá/loại xe (Sedan, SUV, EV) hoặc giải đáp chính sách đặt cọc.",
      cards: [],
      chips: ["Tìm bãi gần nhất", "Chính sách hoàn cọc"],
    };
  }
  if (isThanks) {
    return {
      text: "Không có gì! Chúc bạn di chuyển an toàn. Cần tìm bãi đỗ cứ nhắn mình nhé.",
      cards: [],
      chips: ["Tìm bãi gần nhất", "Bãi giá rẻ nhất"],
    };
  }
  if (isPolicy) {
    return {
      text: "Theo quy định của EZ-Space: tiền cọc giữ chỗ là 50.000đ (giữ ô 10 phút để thanh toán), bạn cần đến bãi trong vòng 20 phút sau giờ đặt để quét QR vào cổng, và được hoàn 100% cọc nếu hủy trong 5 phút đầu tiên.",
      cards: [],
      chips: ["Tìm bãi gần nhất", "Bãi giá rẻ nhất"],
    };
  }

  // Nếu câu hỏi KHÔNG liên quan đến tìm bãi đỗ xe -> tuyệt đối không trả về card bãi đỗ
  if (!hasParkingIntent) {
    return {
      text: "Mình là trợ lý tìm bãi đỗ xe của EZ-Space nên chỉ hỗ trợ tư vấn bãi đỗ, kiểm tra chỗ trống, giá theo khung giờ và hướng dẫn sử dụng ứng dụng. Bạn muốn tìm bãi đỗ theo khu vực, loại xe hay ngân sách nào?",
      cards: [],
      chips: ["Tìm bãi gần nhất", "Bãi giá dưới 20k", "Bãi nào có sạc EV?"],
    };
  }

  if (!userLocation && isNear && !hasNamedPlace) {
    return {
      text: "Bạn chưa bật định vị GPS nên mình chưa xác định được vị trí hiện tại của bạn. Vui lòng bật GPS (bấm biểu tượng 📍 trên thanh chat) để mình tìm bãi đỗ xe gần bạn nhất nhé!",
      cards: [],
      chips: [],
    };
  }

  // Determine filtering for genuine parking queries
  let filtered = sourceLots
    .filter((l) => (l.available?.total ?? 0) > 0)
    .map((l) => {
      let dist = l.distance;
      if (userLocation && l.latitude && l.longitude) {
        dist = calculateDistance(userLocation.latitude, userLocation.longitude, l.latitude, l.longitude);
      }
      const rateInfo = getCurrentLotRate(l.id, l.price);
      return { ...l, distance: dist, activeRate: rateInfo.rate, rateLabel: rateInfo.label };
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
    let reason = `Bãi đỗ phù hợp nhất hiện tại (${lot.rateLabel}: ${lot.activeRate.toLocaleString("vi-VN")}đ/giờ).`;
    if (isCheap) reason = `Bãi đỗ rẻ nhất hiện tại (${lot.activeRate.toLocaleString("vi-VN")}đ/giờ).`;
    else if (isNear) reason = `Bãi đỗ gần bạn nhất hiện tại${distText}.`;
    else if (isAirport) reason = "Bãi đỗ sân bay hiện còn chỗ trống.";

    if (budget < Infinity) {
      const estTotal = lot.activeRate * requestedHours;
      reason =
        requestedHours > 1
          ? `Phù hợp ngân sách ${budget.toLocaleString("vi-VN")}đ (~${estTotal.toLocaleString("vi-VN")}đ cho ${requestedHours} giờ).`
          : `Phù hợp ngân sách ${budget.toLocaleString("vi-VN")}đ (${lot.activeRate.toLocaleString("vi-VN")}đ/giờ · ${lot.rateLabel}).`;
    }

    let tab = "Tất cả";
    if (isSUV) tab = "SUV";
    else if (isEV) tab = "EV";
    else if (isSedan) tab = "Sedan";

    const text =
      budget < Infinity
        ? `Với ngân sách ${budget.toLocaleString("vi-VN")}đ${requestedHours > 1 ? ` cho ${requestedHours} giờ` : "/giờ"}, gợi ý tốt nhất hiện tại là ${lot.name}${distText} với giá ${lot.activeRate.toLocaleString("vi-VN")}đ/giờ (${lot.rateLabel}), hiện còn ${lot.available.total} chỗ trống.`
        : `Mình tìm thấy bãi đỗ phù hợp cho bạn: ${lot.name}${distText} hiện đang có ${lot.available.total} chỗ trống, giá ${lot.activeRate.toLocaleString("vi-VN")}đ/giờ (${lot.rateLabel}).`;

    return {
      text,
      cards: [{ lotId: lot.id, reason, tab }],
      chips: ["Xem bãi khác", "Hỏi về hoàn cọc"],
    };
  }

  if (budget < Infinity) {
    const minRate = Math.min(...sourceLots.map((l) => getCurrentLotRate(l.id, l.price).rate));
    return {
      text: `Hiện không có bãi nào có tổng phí trong ngân sách ${budget.toLocaleString("vi-VN")}đ${requestedHours > 1 ? ` cho ${requestedHours} giờ` : "/giờ"}. Các bãi hiện có giá từ ${minRate.toLocaleString("vi-VN")}đ/giờ.`,
      cards: [],
      chips: ["Bãi giá rẻ nhất", "Xem tất cả bãi"],
    };
  }

  return {
    text: "Rất tiếc, mình không tìm thấy bãi đỗ nào khớp hoàn toàn với yêu cầu của bạn lúc này. Bạn thử tìm kiếm với tiêu chí khác xem sao nhé!",
    cards: [],
    chips: ["Xem tất cả bãi", "Bãi còn chỗ"],
  };
};
