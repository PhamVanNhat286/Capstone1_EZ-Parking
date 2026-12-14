import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { lots as mockLots, type Lot } from "@/lib/mock/lots";
import { getLotsApi } from "@/lib/api";
import { getFallbackResponse, calculateDistance } from "@/lib/ai/fallback";
import { getCurrentLotRate } from "@/lib/pricing";

const normalize = (str: string) =>
  str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const LEGACY_SLUG_TO_ID: Record<string, string> = {
  "hai-chau-a": "1",
  "cau-rong": "2",
  "san-bay-t1": "3",
};

function resolveLotFromList(rawId: unknown, activeLots: Lot[]): Lot | undefined {
  const key = String(rawId || "").trim();
  if (!key) return undefined;
  const direct = activeLots.find((l) => l.id === key);
  if (direct) return direct;

  const mapped = LEGACY_SLUG_TO_ID[key.toLowerCase()];
  if (mapped) {
    const byMapped = activeLots.find((l) => l.id === mapped);
    if (byMapped) return byMapped;
  }

  const normKey = normalize(key);
  return activeLots.find(
    (l) => normalize(l.name).includes(normKey) || normKey.includes(normalize(l.name))
  );
}

function detectMentionedLot(text: string, activeLots: Lot[]): Lot | undefined {
  const normText = normalize(text || "");
  if (!normText) return undefined;

  // 1. Khớp trực tiếp theo tên bãi trong database (ưu tiên tên dài hơn trước)
  const byNameLength = [...activeLots].sort((a, b) => b.name.length - a.name.length);
  for (const lot of byNameLength) {
    const normName = normalize(lot.name);
    const shortName = normName.replace(/^bai do xe\s+|^bai\s+/, "").trim();
    if (normName && normText.includes(normName)) return lot;
    if (shortName.length >= 4 && normText.includes(shortName)) return lot;
  }

  // 2. Khớp theo địa chỉ / từ khóa đặc trưng của bãi
  for (const lot of activeLots) {
    const normAddr = normalize(lot.address || "");
    const streetPart = normAddr.split(",")[0]?.trim();
    if (streetPart && streetPart.length >= 5 && normText.includes(streetPart)) {
      return lot;
    }
  }

  // 3. Từ khóa địa danh phổ biến (tương thích ngược với 3 bãi mặc định)
  if (normText.includes("cau rong") || normText.includes("tran hung dao")) {
    return resolveLotFromList("cau-rong", activeLots);
  }
  if (normText.includes("hai chau") || normText.includes("le duan")) {
    return resolveLotFromList("hai-chau-a", activeLots);
  }
  if (normText.includes("san bay") || normText.includes("ga t1")) {
    return resolveLotFromList("san-bay-t1", activeLots);
  }

  return undefined;
}

export async function POST(req: Request) {
  let message = "";
  let userLocation: { latitude: number; longitude: number } | undefined;
  let activeLots: Lot[] = mockLots;

  try {
    const body = await req.json();
    message = body.message || "";
    userLocation = body.userLocation as { latitude: number; longitude: number } | undefined;

    if (!message.trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const normMsg = normalize(message);
    const asksNearby = /gan nhat|gan toi|gan day|quanh day|gan minh|gan cho|o gan|vi tri hien tai|vi tri cua toi|tim bai.*gan/.test(normMsg);
    const hasNamedPlace = /hai chau|le duan|cau rong|son tra|tran hung dao|san bay|ga t1|cho con|thanh khe|ngu hanh son|lien chieu|vincom|song han|my khe/.test(normMsg);

    // Chưa bật GPS mà hỏi bãi gần nhất / gần tôi (không nêu địa danh cụ thể) -> chỉ nhắc bật GPS, không gợi ý bãi
    if (!userLocation && asksNearby && !hasNamedPlace) {
      return NextResponse.json({
        text: "Bạn chưa bật định vị GPS nên mình chưa xác định được vị trí hiện tại của bạn. Vui lòng bật GPS (bấm biểu tượng 📍 trên thanh chat) để mình tìm bãi đỗ xe gần bạn nhất nhé!",
        cards: [],
        chips: [],
        isFallback: false,
      });
    }

    // Lấy dữ liệu bãi xe và số chỗ trống thời gian thực từ Backend PostgreSQL (/api/lots)
    const liveLots = await getLotsApi();
    const dataSource = liveLots.length > 0 ? "database" : "mock";
    if (liveLots.length > 0) {
      activeLots = liveLots;
    }

    const apiKey = process.env.GEMINI_API_KEY;

    // Nếu chưa cấu hình GEMINI_API_KEY, chuyển sang fallback bot dùng dữ liệu thực tế từ DB
    if (!apiKey || apiKey === "YOUR_GEMINI_API_KEY_HERE") {
      const fallback = getFallbackResponse(message, userLocation, activeLots);
      return NextResponse.json({
        ...fallback,
        isFallback: true,
        dataSource,
      });
    }

    // Danh sách dữ liệu các bãi xe thực tế kèm khoảng cách nếu có GPS
    const lotsSummary = activeLots.map((l) => {
      let distanceKm: number | null = null;
      if (userLocation && typeof userLocation.latitude === "number" && typeof userLocation.longitude === "number") {
        distanceKm = calculateDistance(userLocation.latitude, userLocation.longitude, l.latitude, l.longitude);
      }
      const activeRate = getCurrentLotRate(l.id, l.price);
      return {
        id: l.id,
        name: l.name,
        address: l.address,
        district: l.district,
        latitude: l.latitude,
        longitude: l.longitude,
        distanceKm: distanceKm !== null ? `${distanceKm} km` : "Chưa có GPS",
        distanceValue: distanceKm ?? 9999,
        pricePerHour: activeRate.rate,
        pricingTierLabel: activeRate.label,
        basePricePerHour: l.price,
        totalSlots: l.total,
        availableSlots: l.available.total,
        slotsByType: {
          sedan: l.available.sedan,
          suv: l.available.suv,
          ev: l.available.ev,
        },
        features: l.labels,
      };
    });

    if (userLocation) {
      lotsSummary.sort((a, b) => a.distanceValue - b.distanceValue);
    }

    const lotIdGuide = lotsSummary.map((l) => `- "${l.name}" -> "lotId" BẮT BUỘC là "${l.id}"`).join("\n");
    const validLotIdsList = lotsSummary.map((l) => `'${l.id}'`).join(", ");

    const locationContext = userLocation
      ? `Người dùng ĐÃ BẬT ĐỊNH VỊ GPS: Tọa độ (${userLocation.latitude.toFixed(5)}, ${userLocation.longitude.toFixed(5)}).
Khoảng cách thực tế từ vị trí người dùng đến các bãi xe (đã sắp xếp từ gần đến xa):
${lotsSummary.map((l, i) => `${i + 1}. ${l.name} (${l.address}) - Cách người dùng: ${l.distanceKm} - Còn ${l.availableSlots} chỗ trống`).join("\n")}

QUY TẮC BẮT BUỘC KHI CÓ GPS:
- Khi người dùng hỏi bãi nào gần nhất, gần tôi, hoặc cần tìm bãi đỗ: BẮT BUỘC ưu tiên bãi có khoảng cách gần nhất (khoảng cách nhỏ nhất).
- Trong câu trả lời (text) và lý do (reason), PHẢI nêu rõ khoảng cách cụ thể (ví dụ: "cách bạn khoảng ${lotsSummary[0]?.distanceKm || 'gần bạn'}") để người dùng dễ hình dung.`
      : `Người dùng CHƯA bật GPS.
QUY TẮC BẮT BUỘC KHI CHƯA CÓ GPS:
- Nếu trong câu hỏi người dùng có nhắc đến địa danh cụ thể (ví dụ: Cầu Rồng, Lê Duẩn, Sân bay, Chợ Cồn, Sơn Trà, Hải Châu...), hãy phân tích địa danh đó và gợi ý bãi xe gần địa danh đó.
- Nếu người dùng hỏi bãi gần nhất / gần tôi / tìm bãi đỗ mà KHÔNG nêu địa danh cụ thể: TUYỆT ĐỐI KHÔNG gợi ý bất kỳ bãi xe nào, KHÔNG nhắc tên bãi xe nào và BẮT BUỘC trả về "cards": []. Chỉ trả lời ngắn gọn rằng bạn chưa bật GPS, vui lòng bật GPS (bấm biểu tượng 📍 trên thanh chat) để AI tìm bãi đỗ gần nhất.`;

    const systemInstruction = `
Bạn là trợ lý AI thông minh của nền tảng đỗ xe thông minh "EZ-Space" (Đà Nẵng).
Nhiệm vụ của bạn là hỗ trợ tài xế tìm kiếm bãi xe gần nhất, tư vấn ô đỗ (Sedan, SUV, sạc điện EV), giải đáp giá vé và chính sách đặt chỗ.

THÔNG TIN VỊ TRÍ & BÃI XE:
${locationContext}

Dữ liệu chi tiết các bãi xe hiện có:
${JSON.stringify(lotsSummary, null, 2)}

Chính sách & Quy định EZ-Space:
- Đặt cọc: 50.000 ₫ để giữ chỗ trong 10 phút.
- Thời hạn đến bãi: Có thể quét QR từ 20 phút trước đến 20 phút sau giờ vào đã đặt, nếu ô đỗ đã sẵn sàng. Quá hạn chưa check-in sẽ bị hủy lượt đặt và mất cọc.
- Hoàn cọc: Hoàn 100% tiền cọc nếu người dùng chủ động hủy giữ chỗ trong vòng 5 phút đầu tiên.
- Loại xe hỗ trợ: Sedan, SUV, Xe điện (EV - có trụ sạc).

QUY TẮC ĐỒNG BỘ TUYỆT ĐỐI GIỮA TEXT VÀ CARDS:
- Bãi xe được nhắc tên, địa chỉ, khoảng cách, số chỗ trống và giá tiền trong "text" BẮT BUỘC phải khớp 100% với "lotId" trong mảng "cards", dùng đúng "availableSlots" và "pricePerHour" theo thời gian thực trong dữ liệu!
${lotIdGuide}
- TUYỆT ĐỐI KHÔNG ĐƯỢC: Nói một bãi trong "text" mà lại trả về card của bãi khác.

YÊU CẦU ĐỊNH DẠNG TRẢ VỀ:
- NẾU người dùng hỏi về thao tác tài khoản/ứng dụng (chỉnh sửa hồ sơ, đổi mật khẩu, thêm/xóa xe, nạp/rút tiền, liên kết ngân hàng, xem vé QR, lịch sử, ưu đãi, chính sách) hoặc hỏi ngoài phạm vi tìm bãi đỗ xe: hãy hướng dẫn ngắn gọn đúng mục trong ứng dụng EZ-Space (nêu rõ AI không trực tiếp sửa dữ liệu tài khoản thay người dùng) và BẮT BUỘC trả về "cards": [] (TUYỆT ĐỐI KHÔNG gắn thẻ bãi đỗ xe).
- Chỉ khi người dùng thật sự muốn tìm bãi đỗ xe / hỏi bãi phù hợp / hỏi giá theo khu vực hoặc ngân sách: CHỈ GỢI Ý ĐÚNG 1 BÃI XE PHÙ HỢP NHẤT trong mảng "cards" (tối đa 1 phần tử).
- "lotId" BẮT BUỘC phải là chính xác một trong các id sau: ${validLotIdsList}.

BẮT BUỘC chỉ trả về đúng định dạng JSON tuân thủ schema sau (tuyệt đối không bọc trong thẻ markdown codeblock):
{
  "text": "Câu trả lời thân thiện, lịch sự, ngắn gọn và hữu ích bằng tiếng Việt",
  "cards": [
    {
      "lotId": "chính xác một trong các id: ${validLotIdsList}",
      "reason": "Lý do gợi ý bãi tốt nhất này kèm khoảng cách nếu có (ngắn gọn trong 1 câu)",
      "tab": "Tất cả"
    }
  ]
}
`;

    const ai = new GoogleGenAI({ apiKey });
    const primaryModel = process.env.GEMINI_MODEL || "gemini-2.5-flash";

    let responseText = "";

    try {
      const response = await ai.models.generateContent({
        model: primaryModel,
        contents: message,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
        },
      });
      responseText = response.text || "";
    } catch (modelErr: any) {
      console.warn(`Error with primary model ${primaryModel}, trying fallback model:`, modelErr?.message);
      const backupModel = primaryModel === "gemini-2.5-flash" ? "gemini-2.0-flash" : "gemini-2.5-flash";
      const fallbackResponse = await ai.models.generateContent({
        model: backupModel,
        contents: message,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
        },
      });
      responseText = fallbackResponse.text || "";
    }

    try {
      const cleanJson = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleanJson);

      const rawCards = Array.isArray(parsed.cards) ? parsed.cards : [];
      const finalCards: any[] = [];
      const seen = new Set<string>();

      // Phân tích text trả về để xác định bãi xe được AI nhắc đến trực tiếp từ dữ liệu DB
      const textMentionedLot = detectMentionedLot(parsed.text || "", activeLots);

      for (const card of rawCards) {
        let resolvedLot = textMentionedLot || resolveLotFromList(card.lotId, activeLots);
        if (!resolvedLot && card.reason) {
          resolvedLot = detectMentionedLot(String(card.reason), activeLots);
        }
        const lotId =
          resolvedLot?.id ||
          (userLocation && lotsSummary[0] ? lotsSummary[0].id : activeLots[0]?.id);

        if (lotId && !seen.has(lotId)) {
          seen.add(lotId);
          finalCards.push({ ...card, lotId });
        }
        // ONLY 1 best lot card as requested
        if (finalCards.length >= 1) break;
      }

      // Nếu text có nhắc tới 1 bãi xe cụ thể mà cards lại chưa có card nào, tự động bổ sung card cho đúng bãi đó
      if (textMentionedLot && finalCards.length === 0) {
        finalCards.push({
          lotId: textMentionedLot.id,
          reason: `${textMentionedLot.name} phù hợp nhất với vị trí và yêu cầu của bạn.`,
          tab: "Tất cả",
        });
      }

      return NextResponse.json({
        text: parsed.text || "Mình đã tìm thấy thông tin bãi đỗ cho bạn.",
        cards: finalCards,
        chips: parsed.chips || [],
        isFallback: false,
        dataSource,
      });
    } catch {
      return NextResponse.json({
        text: responseText,
        cards: [],
        chips: [],
        isFallback: false,
        dataSource,
      });
    }
  } catch (error: any) {
    console.error("Gemini API Error:", error?.message || error);
    const fallback = getFallbackResponse(message, userLocation, activeLots);
    return NextResponse.json({
      ...fallback,
      isFallback: true,
      dataSource: activeLots !== mockLots ? "database" : "mock",
      error: error?.message || "Đã dùng phản hồi dự phòng.",
    });
  }
}
