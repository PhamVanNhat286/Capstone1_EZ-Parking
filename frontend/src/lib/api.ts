import { Lot } from "./mock/lots";

const rawApiUrl =
  typeof window === "undefined"
    ? process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api"
    : process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const API_BASE_URL = rawApiUrl.endsWith("/api") ? rawApiUrl : `${rawApiUrl.replace(/\/+$/, "")}/api`;

const LOT_IMAGES: Record<string, { image: string; gradient: string; address: string; district: string; labels: string[] }> = {
  "1": {
    image: "https://images.unsplash.com/photo-1506521781263-d8422e82f27a?w=800&q=80",
    gradient: "from-blue-500 to-cyan-400",
    address: "15 Lê Duẩn, Hải Châu, Đà Nẵng",
    district: "Hải Châu",
    labels: ["Có EV", "Có mái che", "24/7"],
  },
  "2": {
    image: "https://images.unsplash.com/photo-1590674899484-d5640e854abe?w=800&q=80",
    gradient: "from-amber-500 to-orange-400",
    address: "Đường Trần Hưng Đạo, Sơn Trà, Đà Nẵng (Chân Cầu Rồng)",
    district: "Sơn Trà",
    labels: ["Gần Cầu Rồng", "24/7"],
  },
  "3": {
    image: "https://images.unsplash.com/photo-1545179605-1296651e9d43?w=800&q=80",
    gradient: "from-emerald-500 to-teal-400",
    address: "Ga T1, Sân bay Quốc tế Đà Nẵng, Q. Hải Châu",
    district: "Hải Châu",
    labels: ["Có EV", "Ngoài trời", "24/7"],
  },
};

export async function getLotsApi(): Promise<Lot[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/lots`, { cache: "no-store" });
    const json = await res.json();
    if (!json.success || !Array.isArray(json.data)) return [];

    return json.data.map((item: any) => {
      const extra = LOT_IMAGES[String(item.id)] || {
        image: "https://images.unsplash.com/photo-1506521781263-d8422e82f27a?w=800&q=80",
        gradient: "from-blue-500 to-cyan-400",
        address: "Đà Nẵng",
        district: "Đà Nẵng",
        labels: ["24/7"],
      };

      return {
        id: String(item.id),
        name: item.name,
        address: item.address || extra.address,
        district: extra.district,
        latitude: item.latitude ? Number(item.latitude) : 16.0718,
        longitude: item.longitude ? Number(item.longitude) : 108.2222,
        total: item.total || 80,
        available: {
          total: item.available?.total ?? 0,
          sedan: item.available?.sedan ?? 0,
          suv: item.available?.suv ?? 0,
          ev: item.available?.ev ?? 0,
        },
        holding: item.holding ?? 0,
        occupied: item.occupied ?? 0,
        price: item.price ?? 20000,
        labels: extra.labels,
        gradient: extra.gradient,
        image: extra.image,
        previewSlots: Array.isArray(item.preview_slots) ? item.preview_slots : undefined,
      };
    });
  } catch (error) {
    console.warn("Không kết nối được tới Backend, sử dụng dữ liệu fallback:", error);
    return [];
  }
}

export async function getLotByIdApi(lotId: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/lots/${lotId}`, { cache: "no-store" });
    const json = await res.json();
    if (!json.success || !json.data) return null;
    return json.data;
  } catch (error) {
    return null;
  }
}

export async function getLotSlotsApi(lotId: string, token?: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/lots/${lotId}/slots`, {
      cache: "no-store",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!json) throw new Error(`Backend không trả dữ liệu sơ đồ hợp lệ (HTTP ${res.status}).`);
    if (!res.ok || !json.success || !Array.isArray(json.data)) {
      throw new Error(json.message || `Không tải được sơ đồ ô đỗ (HTTP ${res.status}).`);
    }

    return json.data.map((s: any) => ({
      id: s.code || `A${s.id}`,
      dbId: s.id,
      type: s.slot_type === "ev_charging" ? "ev" : s.slot_type === "large" ? "suv" : "sedan",
      status:
        s.status === "available"
          ? "empty"
          : s.status === "holding"
            ? "holding"
            : s.status === "unavailable"
              ? "disabled"
              : s.status,
      rowIndex: s.row_index,
      colIndex: s.col_index,
      isElevator: s.col_index === 0,
      bookedIntervals: Array.isArray(s.booked_intervals) ? s.booked_intervals : [],
    }));
  } catch (error) {
    console.warn("Không thể tải ô đỗ từ Backend:", error);
    if (error instanceof TypeError) throw new Error(`Không kết nối được backend tại ${API_BASE_URL}. Hãy kiểm tra máy chủ và PostgreSQL.`);
    throw error;
  }
}

export async function loginApi(email: string, password: string) {
  const res = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return res.json();
}

export async function registerApi(data: {
  full_name: string;
  email: string;
  phone?: string;
  password: string;
  license_plate?: string;
  vehicle_type?: string;
  vehicle_name?: string;
  vehicles?: Array<{ license_plate: string; vehicle_name?: string; vehicle_type?: string }>;
}) {
  const res = await fetch(`${API_BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function sendOtpApi(email: string, purpose: string) {
  const res = await fetch(`${API_BASE_URL}/auth/send-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, purpose }),
  });
  return res.json();
}

export async function verifyOtpApi(email: string, otp_code: string, purpose: string) {
  const res = await fetch(`${API_BASE_URL}/auth/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, otp_code, purpose }),
  });
  return res.json();
}

export async function checkExistsApi(data: { email?: string; phone?: string }) {
  const res = await fetch(`${API_BASE_URL}/auth/check-exists`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function resetPasswordApi(data: { email: string; new_password: string; otp_code?: string }) {
  const res = await fetch(`${API_BASE_URL}/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  return res.json();
}



export async function getMeApi(token: string) {
  const res = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.json();
}

export async function updateProfileApi(
  token: string,
  data: { full_name?: string; email?: string; phone?: string; avatar_url?: string; avatar?: string }
) {
  const res = await fetch(`${API_BASE_URL}/auth/profile`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function changePasswordApi(
  token: string,
  data: { old_password: string; new_password: string }
) {
  const res = await fetch(`${API_BASE_URL}/auth/change-password`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
  return res.json();
}

// ================= VEHICLE APIS =================
export async function getVehiclesApi(token: string) {
  const res = await fetch(`${API_BASE_URL}/vehicles`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({ success: false }));
  return { ...data, status: res.status };
}

export async function addVehicleApi(
  token: string,
  data: { license_plate: string; vehicle_name?: string; vehicle_type?: string }
) {
  const res = await fetch(`${API_BASE_URL}/vehicles`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function updateVehicleApi(
  token: string,
  id: string,
  data: { license_plate?: string; vehicle_name?: string; vehicle_type?: string }
) {
  const res = await fetch(`${API_BASE_URL}/vehicles/${id}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteVehicleApi(token: string, id: string) {
  const res = await fetch(`${API_BASE_URL}/vehicles/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.json();
}

// ================= RESERVATION APIS (ANTI-DOUBLE BOOKING) =================
export async function holdSpotApi(data: {
  parking_lot_id: string | number;
  slot_id: string | number;
  vehicle_id?: string | number;
  estimated_hours?: number;
  start_time?: string;
  expected_end_time?: string;
  token?: string;
}) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (data.token) {
    headers["Authorization"] = `Bearer ${data.token}`;
  }

  const res = await fetch(`${API_BASE_URL}/reservations/hold`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      parking_lot_id: data.parking_lot_id,
      slot_id: data.slot_id,
      vehicle_id: data.vehicle_id,
      estimated_hours: data.estimated_hours,
      start_time: data.start_time,
      expected_end_time: data.expected_end_time,
    }),
  });

  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, ...json };
}

export async function releaseSpotApi(reservationId: string | number, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/reservations/${reservationId}/release`, {
    method: "POST",
    headers,
  });
  return res.json().catch(() => ({ success: false }));
}

export async function payDepositApi(reservationId: string | number, provider = "vnpay", token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/reservations/${reservationId}/pay-deposit`, {
    method: "POST",
    headers,
    body: JSON.stringify({ provider }),
  });
  return res.json().catch(() => ({ success: false }));
}

export async function applyReservationVoucherApi(
  reservationId: string | number,
  voucherCode: string | null,
  paymentMethod?: "wallet" | "vnpay" | "bank" | null,
  token?: string
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/reservations/${reservationId}/apply-voucher`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      voucher_code: voucherCode,
      payment_method: paymentMethod ?? null,
    }),
  });
  return res.json().catch(() => ({ success: false, message: "Lỗi kết nối máy chủ" })) as Promise<{
    success: boolean;
    message?: string;
    data?: {
      reservation_id: number;
      voucher_code: string | null;
      discount_amount: number;
      raw_booked_fee: number;
      final_booked_fee: number;
    };
  }>;
}

export async function getActiveReservationApi(token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/reservations/active`, { headers });
  return res.json().catch(() => ({ success: false, data: null }));
}



// ================= RESERVATIONS HISTORY & DETAIL =================
export async function getReservationsApi(token?: string, status = "all", limit = 50) {
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/reservations?status=${status}&limit=${limit}`, { headers, cache: "no-store" });
  return res.json().catch(() => ({ success: false, data: [] }));
}

export async function getReservationByIdApi(id: string | number, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/reservations/${id}`, { headers, cache: "no-store" });
  return res.json().catch(() => ({ success: false, data: null }));
}

export type RelocationOption = { id: number; code: string };

export async function getRelocationOptionsApi(id: string | number, token?: string) {
  const res = await fetch(`${API_BASE_URL}/reservations/${id}/relocation-options`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store",
  });
  return res.json() as Promise<{ success: boolean; message?: string; data?: { needsMove: boolean; originalSlot: string; options: RelocationOption[] } }>;
}

export async function switchReservationSlotApi(id: string | number, slotId: number, token?: string) {
  const res = await fetch(`${API_BASE_URL}/reservations/${id}/switch-slot`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ slot_id: slotId }),
  });
  return res.json() as Promise<{ success: boolean; message?: string; data?: { slot_id: number; slot_code: string } }>;
}

export async function requestOccupiedSlotRefundApi(id: string | number, token?: string) {
  const res = await fetch(`${API_BASE_URL}/reservations/${id}/refund-request`, {
    method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return res.json() as Promise<{ success: boolean; message?: string; data?: { status: string; refund_amount: number; wallet_balance: number } }>;
}

export type PendingRefund = { id: number; reservation_id: number; amount: number; provider: string; created_at: string; lot_name: string; slot_code: string; customer_name: string; customer_email: string };

export async function getPendingRefundsApi(token: string) {
  const res = await fetch(`${API_BASE_URL}/refunds/pending`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  return res.json() as Promise<{ success: boolean; message?: string; data?: PendingRefund[] }>;
}

export async function confirmManualRefundApi(paymentId: number, transferReference: string, token: string) {
  const res = await fetch(`${API_BASE_URL}/refunds/${paymentId}/confirm`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ transfer_reference: transferReference, transferred: true }),
  });
  return res.json() as Promise<{ success: boolean; message?: string }>;
}

// ================= KIOSK GATE APIS =================
export async function kioskScanInApi(
  data: { ticket_code?: string; reservation_id?: string | number; parking_lot_id?: string | number },
  token?: string
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/kiosk/scan-in`, {
    method: "POST",
    headers,
    body: JSON.stringify(data),
  });
  return res.json().catch(() => ({ success: false, message: "Lỗi kết nối máy chủ" }));
}

export interface CheckoutPaymentInfo {
  attempt_id: string;
  booking_id: string;
  transfer_code: string;
  transfer_content: string;
  amount_vnd: number;
  bank_bin: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  qr_url: string;
  expires_at: string;
  status: "pending" | "success" | "late" | "expired";
  purpose?: "deposit" | "checkout";
  checkout_total_vnd?: number;
  overdue_fee_vnd?: number;
  overdue_minutes?: number;
  overdue_blocks?: number;
}

export interface CheckoutSummaryData {
  reservation_id: number;
  slot_code: string;
  lot_name: string;
  vehicle_plate?: string | null;
  vehicle_name?: string | null;
  customer_name?: string | null;
  check_in_at?: string;
  check_out_at?: string;
  expected_end_time?: string;
  duration_minutes: number;
  duration_text: string;
  booked_hours: number;
  booked_fee: number;
  overdue_minutes: number;
  overdue_blocks: number;
  overdue_hours: number;
  penalty_block_minutes: number;
  penalty_per_block: number;
  overdue_fee: number;
  deposit_amount: number;
  total_amount: number;
  additional_fee: number;
  refund_fee: number;
  status?: string;
  payment_required?: boolean;
  payment?: CheckoutPaymentInfo | null;
  active_payment?: CheckoutPaymentInfo | null;
  qr_error?: string;
}

export async function kioskScanOutApi(
  data: {
    ticket_code?: string;
    reservation_id?: string | number;
    slot_code?: string;
    parking_lot_id?: string | number;
    confirm_cash?: boolean;
  },
  token?: string
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/kiosk/scan-out`, {
    method: "POST",
    headers,
    body: JSON.stringify(data),
  });
  return res.json().catch(() => ({ success: false, message: "Lỗi kết nối máy chủ" }));
}

export async function getCheckoutQuoteApi(reservationId: string | number, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE_URL}/reservations/${encodeURIComponent(String(reservationId))}/checkout-quote`, {
    headers,
    cache: "no-store",
  });
  return res.json().catch(() => ({ success: false, message: "Lỗi kết nối máy chủ" })) as Promise<{
    success: boolean;
    message?: string;
    data?: CheckoutSummaryData;
  }>;
}

export async function createCheckoutBankQrApi(reservationId: string | number, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE_URL}/payment/create-checkout-bank`, {
    method: "POST",
    headers,
    body: JSON.stringify({ reservationId }),
  });
  return res.json().catch(() => ({ success: false, message: "Lỗi kết nối máy chủ" }));
}

export async function getBankPaymentStatusApi(attemptId: string) {
  const res = await fetch(`${API_BASE_URL}/payment/bank-status/${encodeURIComponent(attemptId)}`, {
    cache: "no-store",
  });
  return res.json().catch(() => ({ success: false })) as Promise<{
    success: boolean;
    payment?: CheckoutPaymentInfo;
  }>;
}

export async function payCheckoutWalletApi(reservationId: string | number, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(
    `${API_BASE_URL}/reservations/${encodeURIComponent(String(reservationId))}/pay-checkout-wallet`,
    {
      method: "POST",
      headers,
    }
  );
  return res.json().catch(() => ({ success: false, message: "Lỗi kết nối máy chủ" }));
}

export async function getKioskSessionsApi(parkingLotId: string | number = 1, status = "all", token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/kiosk/sessions?parking_lot_id=${parkingLotId}&status=${status}`, {
    headers,
    cache: "no-store",
  });
  return res.json().catch(() => ({ success: false, data: [] }));
}

export async function getKioskStatsApi(parkingLotId: string | number = 1, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/kiosk/stats?parking_lot_id=${parkingLotId}`, {
    headers,
    cache: "no-store",
  });
  return res.json().catch(() => ({ success: false, data: null }));
}

// ================= CHAT AI HISTORY (ĐỒNG BỘ ĐA THIẾT BỊ) =================

export async function getChatHistoryApi(token: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/chat/history`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi getChatHistoryApi:", err);
    return { success: false, data: [] };
  }
}

export async function saveChatMessageApi(
  token: string,
  data: { role: "user" | "ai"; message: string; cards?: any[]; chips?: string[] }
) {
  try {
    const res = await fetch(`${API_BASE_URL}/chat/message`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi saveChatMessageApi:", err);
    return { success: false };
  }
}

export async function syncChatHistoryApi(token: string, messages: any[]) {
  try {
    const res = await fetch(`${API_BASE_URL}/chat/sync`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ messages }),
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi syncChatHistoryApi:", err);
    return { success: false };
  }
}

export async function clearChatHistoryApi(token: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/chat/history`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi clearChatHistoryApi:", err);
    return { success: false };
  }
}

// ================= CANCELLATION & WALLET APIS =================

export async function cancelReservationApi(reservationId: string | number, token?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE_URL}/reservations/${reservationId}/cancel`, {
    method: "POST",
    headers,
  });
  return res.json().catch(() => ({ success: false, message: "Lỗi kết nối máy chủ khi hủy đơn" }));
}

export async function getWalletApi(token: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/wallet`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi getWalletApi:", err);
    return { success: false, data: { balance: 0, transactions: [] } };
  }
}

export async function withdrawWalletApi(
  token: string,
  data: { amount: number; account_id: number; request_id: string }
) {
  try {
    const res = await fetch(`${API_BASE_URL}/wallet/withdraw`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi withdrawWalletApi:", err);
    return { success: false, message: "Lỗi kết nối máy chủ khi yêu cầu rút tiền" };
  }
}

export async function topupWalletApi(token: string, amount = 50000) {
  try {
    const res = await fetch(`${API_BASE_URL}/payment/create-wallet-topup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ amount }),
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi topupWalletApi:", err);
    return { success: false, message: "Lỗi kết nối máy chủ khi nạp tiền" };
  }
}

export async function getWalletTopupStatusApi(token: string, attemptId: string) {
  const res = await fetch(`${API_BASE_URL}/payment/wallet-topup-status/${encodeURIComponent(attemptId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  return res.json();
}

// ================= BANK ACCOUNTS APIS =================
export async function getBankAccountsApi(token: string) {
  try {
    const res = await fetch(`${API_BASE_URL}/bank-accounts`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi getBankAccountsApi:", err);
    return { success: false, data: [] };
  }
}

export async function addBankAccountApi(
  token: string,
  data: {
    type?: string;
    bank_name: string;
    account_number: string;
    account_name: string;
    branch?: string;
    is_default?: boolean;
  }
) {
  try {
    const res = await fetch(`${API_BASE_URL}/bank-accounts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi addBankAccountApi:", err);
    return { success: false, message: "Lỗi kết nối máy chủ khi thêm tài khoản ngân hàng" };
  }
}

export async function updateBankAccountApi(
  token: string,
  id: string | number,
  data: {
    type?: string;
    bank_name?: string;
    account_number?: string;
    account_name?: string;
    branch?: string;
    is_default?: boolean;
  }
) {
  try {
    const res = await fetch(`${API_BASE_URL}/bank-accounts/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi updateBankAccountApi:", err);
    return { success: false, message: "Lỗi kết nối máy chủ khi sửa tài khoản ngân hàng" };
  }
}

export async function deleteBankAccountApi(token: string, id: string | number) {
  try {
    const res = await fetch(`${API_BASE_URL}/bank-accounts/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi deleteBankAccountApi:", err);
    return { success: false, message: "Lỗi kết nối máy chủ khi xóa tài khoản ngân hàng" };
  }
}

export interface PlatformConfig {
  hold_timeout_minutes: number;
  arrival_timeout_minutes: number;
  deposit_amount: number;
  commission_rate: number;
  maintenance_mode: boolean;
  overdue_penalty_block_minutes: number;
  overdue_penalty_per_block: number;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  hold_timeout_minutes: 10,
  arrival_timeout_minutes: 20,
  deposit_amount: 50000,
  commission_rate: 5,
  maintenance_mode: false,
  overdue_penalty_block_minutes: 5,
  overdue_penalty_per_block: 5000,
};

export async function getPlatformConfigApi(): Promise<PlatformConfig> {
  try {
    const res = await fetch(`${API_BASE_URL}/platform-config`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok || !json?.success || !json?.data) return { ...DEFAULT_PLATFORM_CONFIG };
    return {
      hold_timeout_minutes: Number(json.data.hold_timeout_minutes) || DEFAULT_PLATFORM_CONFIG.hold_timeout_minutes,
      arrival_timeout_minutes: Number(json.data.arrival_timeout_minutes) || DEFAULT_PLATFORM_CONFIG.arrival_timeout_minutes,
      deposit_amount: Number(json.data.deposit_amount) || DEFAULT_PLATFORM_CONFIG.deposit_amount,
      commission_rate: Number(json.data.commission_rate) || DEFAULT_PLATFORM_CONFIG.commission_rate,
      maintenance_mode: Boolean(json.data.maintenance_mode),
      overdue_penalty_block_minutes:
        Number(json.data.overdue_penalty_block_minutes) || DEFAULT_PLATFORM_CONFIG.overdue_penalty_block_minutes,
      overdue_penalty_per_block:
        Number(json.data.overdue_penalty_per_block) || DEFAULT_PLATFORM_CONFIG.overdue_penalty_per_block,
    };
  } catch {
    return { ...DEFAULT_PLATFORM_CONFIG };
  }
}

export async function setDefaultBankAccountApi(token: string, id: string | number) {
  try {
    const res = await fetch(`${API_BASE_URL}/bank-accounts/${id}/default`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
    });
    return await res.json();
  } catch (err) {
    console.error("Lỗi setDefaultBankAccountApi:", err);
    return { success: false, message: "Lỗi kết nối máy chủ khi đặt tài khoản mặc định" };
  }
}
