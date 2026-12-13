import { create } from "zustand";
import { persist } from "zustand/middleware";
import { clearAuthCookies, setAuthCookies } from "@/lib/authCookies";

export type Vehicle = {
  id: string;
  plate: string;
  type: "Sedan" | "SUV" | "EV";
  name: string;
  isPrimary?: boolean;
  evBodyType?: "Sedan" | "SUV"; // Dáng xe của xe điện (Sedan hoặc SUV)
};

export type BookingStatus = "holding" | "paid" | "entered" | "completed" | "forfeited" | "cancelled" | "refunded";

export type Booking = {
  id: string;
  backendId?: number;
  lotId: string;
  spotId: string;
  vehicleId: string;
  estimatedHours?: number;
  startTime?: string;
  endTime?: string;
  depositAmount?: number;
  status: BookingStatus;
  holdExpiresAt: number; // timestamp
  arrivalExpiresAt?: number; // timestamp
  enteredAt?: number; // timestamp
  exitedAt?: number; // timestamp
  paymentMethod?: "vnpay" | "bank" | "momo" | "card" | "wallet";
  createdAt: number;
};

export type SavedPaymentAccount = {
  id: string;
  type: "vnpay" | "momo" | "banking";
  accountName: string;
  accountNumber: string;
  bankName?: string;
  isDefault?: boolean;
  createdAt: number;
};


export type AIMessage = {
  id: string;
  role: "user" | "ai";
  text: string;
  cards?: { lotId: string; reason: string; tab?: string }[];
  chips?: string[];
  timestamp: number;
};

export const getUserChatKey = (user?: { email?: string; phone?: string } | null): string => {
  if (!user) return "guest";
  const email = user.email?.trim().toLowerCase();
  if (email) return `user_${email}`;
  const phone = user.phone?.trim();
  if (phone) return `user_${phone}`;
  return "guest";
};

type StoreState = {
  user: { id?: string | number; name: string; phone: string; email?: string; token?: string; role?: string; avatar?: string; wallet_balance?: number; isLoggedIn: boolean } | null;
  walletBalance: number;
  setWalletBalance: (balance: number) => void;
  updateWalletBalance: (delta: number) => void;
  completedTripsCount: number | null;
  setCompletedTripsCount: (count: number | null) => void;
  activeTicketsCount: number | null;
  setActiveTicketsCount: (count: number | null) => void;
  vehicles: Vehicle[];
  setVehicles: (vehicles: Vehicle[]) => void;
  activeBooking: Booking | null;
  history: Booking[];
  toasts: { id: string; message: string; type?: "info" | "error" | "success" }[];
  settings: { theme: "light" | "dark"; notifications: boolean };
  setSettings: (updates: Partial<{ theme: "light" | "dark"; notifications: boolean }>) => void;
  linkedWallet: boolean;
  toggleWallet: () => void;
  addVehicle: (v: Vehicle) => void;
  updateVehicle: (id: string, v: Partial<Vehicle>) => void;
  deleteVehicle: (id: string) => void;
  setDefaultVehicle: (id: string) => void;
  reorderVehicles: (vehicles: Vehicle[]) => void;
  
  aiMessages: AIMessage[];
  chatHistories?: Record<string, AIMessage[]>;
  addAiMessage: (msg: AIMessage) => void;
  clearAiMessages: () => void;

  favoriteLots: string[];
  toggleFavoriteLot: (lotId: string) => void;

  userAvatars?: Record<string, string>;
  setUserAvatar: (avatar: string) => void;
  removeUserAvatar: () => void;

  userPaymentAccounts?: Record<string, SavedPaymentAccount[]>;
  savedPaymentAccounts: SavedPaymentAccount[];
  setSavedPaymentAccounts: (accounts: SavedPaymentAccount[]) => void;
  addSavedPaymentAccount: (account: SavedPaymentAccount) => void;
  updateSavedPaymentAccount: (id: string, updates: Partial<SavedPaymentAccount>) => void;
  deleteSavedPaymentAccount: (id: string) => void;
  setDefaultPaymentAccount: (id: string) => void;

  // Actions
  login: (userData?: { id?: string | number; name?: string; phone?: string; email?: string; token?: string; role?: string; avatar?: string; vehicles?: Vehicle[] }) => void;
  updateUser: (data: Partial<{ name: string; phone: string; email: string; avatar: string }>) => void;
  logout: () => void;
  holdSpot: (lotId: string, spotId: string, vehicleId: string, estimatedHours?: number, startTime?: string, endTime?: string, backendId?: number, serverHoldExpiresAt?: number, depositAmount?: number) => void;
  setBookingHours: (hours: number, startTime?: string, endTime?: string) => void;
  isDemo: boolean;
  setDemo: (val: boolean) => void;
  lastPaymentMethod: "vnpay" | "bank" | "momo" | "card" | "wallet" | null;
  appliedVoucherCode: string | null;
  applyVoucher: (code: string) => void;
  clearVoucher: () => void;
  payDeposit: (method: "vnpay" | "bank" | "momo" | "card" | "wallet", serverArrivalExpiresAt?: number) => void;
  cancelBooking: () => void;
  releaseSpot: () => void;
  completeBooking: () => void;
  lateIPNRefund: () => void;
  markEntered: () => void;
  markCompleted: () => void;
  markExpired: () => void;
  fastForward: () => void;
  addToast: (message: string, type?: "info" | "error" | "success") => void;
  removeToast: (id: string) => void;
  clearToasts: () => void;
  tick: () => void; // call every second to check expirations
};

export const useStore = create<StoreState>()(
  persist(
    (set, get) => ({
      user: null,
      walletBalance: 0,
      setWalletBalance: (balance: number) => set({ walletBalance: balance }),
      updateWalletBalance: (delta: number) => set((s) => ({ walletBalance: Math.max(0, (s.walletBalance || 0) + delta) })),
      completedTripsCount: null,
      setCompletedTripsCount: (count: number | null) => set({ completedTripsCount: count }),
      activeTicketsCount: null,
      setActiveTicketsCount: (count: number | null) => set({ activeTicketsCount: count }),
      vehicles: [],
      activeBooking: null,
      history: [],
      toasts: [],
      isDemo: false,
      lastPaymentMethod: null,
      appliedVoucherCode: null,
      applyVoucher: (code: string) => set({ appliedVoucherCode: code.trim().toUpperCase() || null }),
      clearVoucher: () => set({ appliedVoucherCode: null }),
      settings: { theme: "light", notifications: true },
      linkedWallet: false,
      userPaymentAccounts: {},
      savedPaymentAccounts: [],

      setSavedPaymentAccounts: (accounts) =>
        set((state) => {
          const key = getUserChatKey(state.user);
          const allMap = state.userPaymentAccounts || {};
          if (typeof window !== "undefined") {
            try {
              localStorage.setItem(`ez_payments_${key}`, JSON.stringify(accounts));
            } catch {}
          }
          return {
            savedPaymentAccounts: accounts,
            userPaymentAccounts: {
              ...allMap,
              [key]: accounts,
            },
          };
        }),

      addSavedPaymentAccount: (account) => {
        const state = get();
        const key = getUserChatKey(state.user);
        const allMap = state.userPaymentAccounts || {};
        const currentList = allMap[key] || state.savedPaymentAccounts || [];

        // RÀNG BUỘC NGHIỆP VỤ: Không được trùng cặp (ngân hàng + STK) trên toàn hệ thống
        const cleanBank = (account.bankName || "").trim().toLowerCase();
        const cleanNumber = account.accountNumber.trim().replace(/\s+/g, "").toLowerCase();

        for (const [userKey, list] of Object.entries(allMap)) {
          const dup = (list || []).find(
            (a) =>
              (a.bankName || "").trim().toLowerCase() === cleanBank &&
              a.accountNumber.trim().replace(/\s+/g, "").toLowerCase() === cleanNumber
          );
          if (dup) {
            if (userKey !== key) {
              get().addToast(
                `Tài khoản ngân hàng ${account.bankName} (STK: ${account.accountNumber}) đã được liên kết với một tài khoản khác trong hệ thống.`,
                "error"
              );
            } else {
              get().addToast(`Bạn đã liên kết tài khoản ngân hàng này rồi.`, "error");
            }
            return;
          }
        }

        const isFirst = currentList.length === 0;
        const newAccount = { ...account, isDefault: account.isDefault ?? isFirst };
        const list = newAccount.isDefault
          ? currentList.map((a) => ({ ...a, isDefault: false }))
          : currentList;
        const updated = [newAccount, ...list];

        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(`ez_payments_${key}`, JSON.stringify(updated));
          } catch {}
        }

        set({
          savedPaymentAccounts: updated,
          userPaymentAccounts: {
            ...allMap,
            [key]: updated,
          },
          lastPaymentMethod: newAccount.type === "banking" ? "bank" : (newAccount.type as any),
        });
      },

      updateSavedPaymentAccount: (id, updates) => {
        const state = get();
        const key = getUserChatKey(state.user);
        const allMap = state.userPaymentAccounts || {};
        const currentList = allMap[key] || state.savedPaymentAccounts || [];

        // Kiểm tra trùng nếu sửa bankName hoặc accountNumber
        if (updates.bankName && updates.accountNumber) {
          const cleanBank = updates.bankName.trim().toLowerCase();
          const cleanNumber = updates.accountNumber.trim().replace(/\s+/g, "").toLowerCase();

          for (const [userKey, list] of Object.entries(allMap)) {
            const dup = (list || []).find(
              (a) =>
                a.id !== id &&
                (a.bankName || "").trim().toLowerCase() === cleanBank &&
                a.accountNumber.trim().replace(/\s+/g, "").toLowerCase() === cleanNumber
            );
            if (dup) {
              if (userKey !== key) {
                get().addToast(
                  `Tài khoản ngân hàng ${updates.bankName} (STK: ${updates.accountNumber}) đã được liên kết với một tài khoản khác trong hệ thống.`,
                  "error"
                );
              } else {
                get().addToast(`Bạn đã có tài khoản ngân hàng này rồi.`, "error");
              }
              return;
            }
          }
        }

        const updated = currentList.map((a) => (a.id === id ? { ...a, ...updates } : a));

        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(`ez_payments_${key}`, JSON.stringify(updated));
          } catch {}
        }

        set({
          savedPaymentAccounts: updated,
          userPaymentAccounts: {
            ...allMap,
            [key]: updated,
          },
        });
      },

      deleteSavedPaymentAccount: (id) =>
        set((state) => {
          const key = getUserChatKey(state.user);
          const allMap = state.userPaymentAccounts || {};
          const currentList = allMap[key] || state.savedPaymentAccounts || [];
          const remaining = currentList.filter((a) => a.id !== id);
          if (remaining.length > 0 && !remaining.some((a) => a.isDefault)) {
            remaining[0].isDefault = true;
          }

          if (typeof window !== "undefined") {
            try {
              localStorage.setItem(`ez_payments_${key}`, JSON.stringify(remaining));
            } catch {}
          }

          return {
            savedPaymentAccounts: remaining,
            userPaymentAccounts: {
              ...allMap,
              [key]: remaining,
            },
          };
        }),

      setDefaultPaymentAccount: (id) =>
        set((state) => {
          const key = getUserChatKey(state.user);
          const allMap = state.userPaymentAccounts || {};
          const currentList = allMap[key] || state.savedPaymentAccounts || [];
          const found = currentList.find((a) => a.id === id);
          const updated = currentList.map((a) => ({
            ...a,
            isDefault: a.id === id,
          }));

          if (typeof window !== "undefined") {
            try {
              localStorage.setItem(`ez_payments_${key}`, JSON.stringify(updated));
            } catch {}
          }

          return {
            savedPaymentAccounts: updated,
            userPaymentAccounts: {
              ...allMap,
              [key]: updated,
            },
            lastPaymentMethod: found?.type === "banking" ? "bank" : ((found?.type as any) || null),
          };
        }),

      setSettings: (updates) => set((state) => ({ settings: { ...state.settings, ...updates } })),
      toggleWallet: () => set((state) => ({ linkedWallet: !state.linkedWallet })),
      
      setVehicles: (vehicles) => set({ vehicles }),
      addVehicle: (v) => set((state) => ({ vehicles: [...state.vehicles, v] })),
      updateVehicle: (id, v) => set((state) => ({ vehicles: state.vehicles.map(x => x.id === id ? { ...x, ...v } : x) })),
      deleteVehicle: (id) => set((state) => ({ vehicles: state.vehicles.filter(x => x.id !== id) })),
      setDefaultVehicle: (id) => set((state) => ({ 
        vehicles: state.vehicles.map(x => ({ ...x, isPrimary: x.id === id })) 
      })),
      reorderVehicles: (vehicles) => set({ vehicles }),

      aiMessages: [],
      chatHistories: {},
      addAiMessage: (msg) =>
        set((state) => {
          const key = getUserChatKey(state.user);
          const currentHistories = state.chatHistories || {};
          const currentList = currentHistories[key] || state.aiMessages || [];
          const updated = [...currentList, msg];
          return {
            aiMessages: updated,
            chatHistories: {
              ...currentHistories,
              [key]: updated,
            },
          };
        }),
      clearAiMessages: () =>
        set((state) => {
          const key = getUserChatKey(state.user);
          const currentHistories = state.chatHistories || {};
          return {
            aiMessages: [],
            chatHistories: {
              ...currentHistories,
              [key]: [],
            },
          };
        }),

      favoriteLots: [],
      toggleFavoriteLot: (lotId: string) =>
        set((state) => {
          const current = state.favoriteLots || [];
          const exists =
            current.includes(lotId) ||
            ((lotId === "3" || lotId === "san-bay-t1") && current.some((id) => id === "3" || id === "san-bay-t1")) ||
            ((lotId === "1" || lotId === "hai-chau-a") && current.some((id) => id === "1" || id === "hai-chau-a")) ||
            ((lotId === "2" || lotId === "cau-rong") && current.some((id) => id === "2" || id === "cau-rong"));

          let next: string[];
          if (exists) {
            next = current.filter((id) => {
              if (id === lotId) return false;
              if ((lotId === "3" || lotId === "san-bay-t1") && (id === "3" || id === "san-bay-t1")) return false;
              if ((lotId === "1" || lotId === "hai-chau-a") && (id === "1" || id === "hai-chau-a")) return false;
              if ((lotId === "2" || lotId === "cau-rong") && (id === "2" || id === "cau-rong")) return false;
              return true;
            });
          } else {
            next = [...current, lotId];
          }

          if (typeof window !== "undefined") {
            try {
              localStorage.setItem("ez_favorite_lots", JSON.stringify(next));
            } catch {}
          }
          return { favoriteLots: next };
        }),

      setDemo: (val) => set({ isDemo: val }),
      userAvatars: {},
      setUserAvatar: (avatar) =>
        set((state) => {
          const key = getUserChatKey(state.user);
          const currentAvatars = state.userAvatars || {};
          const updatedAvatars = { ...currentAvatars, [key]: avatar };
          if (typeof window !== "undefined") {
            try {
              localStorage.setItem(`ez_avatar_${key}`, avatar);
            } catch {}
          }
          return {
            user: state.user ? { ...state.user, avatar } : null,
            userAvatars: updatedAvatars,
          };
        }),
      removeUserAvatar: () =>
        set((state) => {
          const key = getUserChatKey(state.user);
          const currentAvatars = { ...(state.userAvatars || {}) };
          delete currentAvatars[key];
          if (typeof window !== "undefined") {
            try {
              localStorage.removeItem(`ez_avatar_${key}`);
            } catch {}
          }
          return {
            user: state.user ? { ...state.user, avatar: "" } : null,
            userAvatars: currentAvatars,
          };
        }),
      login: (userData) => {
        const resolvedToken = userData?.token || "ezspace-session";
        const resolvedRole = userData?.role || "customer";
        const tempUser = {
          id: userData?.id,
          name: userData?.name || "Người dùng",
          phone: userData?.phone || "",
          email: userData?.email || "",
          token: userData?.token,
          role: resolvedRole,
          isLoggedIn: true,
        };
        const key = getUserChatKey(tempUser);
        let cachedAvatar = "";
        let cachedPayments: SavedPaymentAccount[] = [];
        if (typeof window !== "undefined") {
          setAuthCookies(resolvedToken, resolvedRole);
          try {
            if (userData?.token) {
              localStorage.setItem("ezspace_token", userData.token);
            }
            cachedAvatar = localStorage.getItem(`ez_avatar_${key}`) || "";
            const rawPay = localStorage.getItem(`ez_payments_${key}`);
            if (rawPay) cachedPayments = JSON.parse(rawPay);
          } catch {}
        }
        const resolvedAvatar = userData?.avatar || cachedAvatar || "";
        const newUser = {
          ...tempUser,
          avatar: resolvedAvatar,
        };
        set((state) => {
          const histories = state.chatHistories || {};
          const avatars = state.userAvatars || {};
          const paymentMap = state.userPaymentAccounts || {};
          const updatedAvatars = resolvedAvatar ? { ...avatars, [key]: resolvedAvatar } : avatars;
          const userAccounts = cachedPayments.length > 0 ? cachedPayments : (paymentMap[key] || []);

          return {
            user: newUser,
            walletBalance: 0,
            completedTripsCount: null,
            activeTicketsCount: null,
            lastPaymentMethod: null,
            linkedWallet: false,
            userAvatars: updatedAvatars,
            vehicles: userData?.vehicles || [],
            // Chỉ tải đúng lịch sử chat của tài khoản này
            aiMessages: histories[key] || [],
            // Chỉ tải đúng phương thức thanh toán riêng của tài khoản này
            savedPaymentAccounts: userAccounts,
            appliedVoucherCode: null,
            userPaymentAccounts: {
              ...paymentMap,
              [key]: userAccounts,
            },
          };
        });
      },
      updateUser: (data) =>
        set((state) => {
          if (!state.user) return { user: null };
          const updatedUser = { ...state.user, ...data };
          const key = getUserChatKey(updatedUser);
          const avatars = state.userAvatars || {};
          const updatedAvatars = data.avatar !== undefined ? { ...avatars, [key]: data.avatar } : avatars;
          if (data.avatar !== undefined && typeof window !== "undefined") {
            try {
              if (data.avatar) {
                localStorage.setItem(`ez_avatar_${key}`, data.avatar);
              } else {
                localStorage.removeItem(`ez_avatar_${key}`);
              }
            } catch {}
          }
          return {
            user: updatedUser,
            userAvatars: updatedAvatars,
          };
        }),
      logout: () => {
        if (typeof window !== "undefined") {
          try {
            localStorage.removeItem("ezspace_token");
          } catch {}
          // Xóa cookie cho Proxy/Middleware
          clearAuthCookies();
        }
        set((state) => {
          const histories = state.chatHistories || {};
          return {
            user: null,
            walletBalance: 0,
            completedTripsCount: null,
            activeTicketsCount: null,
            lastPaymentMethod: null,
            linkedWallet: false,
            vehicles: [],
            activeBooking: null,
            history: [],
            // Đăng xuất: dọn sạch dữ liệu thanh toán để bảo mật cho từng tài khoản
            savedPaymentAccounts: [],
            appliedVoucherCode: null,
            aiMessages: histories["guest"] || [],
          };
        });
      },
      
      holdSpot: (lotId, spotId, vehicleId, estimatedHours = 2, startTime, endTime, backendId, serverHoldExpiresAt, depositAmount) => {
        const newBooking: Booking = {
          id: backendId ? `EZ-${backendId}` : "EZ-" + Math.floor(Math.random() * 10000),
          backendId,
          lotId,
          spotId,
          vehicleId,
          estimatedHours,
          startTime,
          endTime,
          depositAmount,
          status: "holding",
          holdExpiresAt: serverHoldExpiresAt || (Date.now() + 10 * 60 * 1000), // 10 minutes from now
          createdAt: Date.now(),
        };
        set({ activeBooking: newBooking, appliedVoucherCode: null });
      },


      setBookingHours: (hours, startTime, endTime) => set((state) => ({
        activeBooking: state.activeBooking
          ? {
              ...state.activeBooking,
              estimatedHours: Math.max(1, Math.ceil(hours)),
              ...(startTime ? { startTime } : {}),
              ...(endTime ? { endTime } : {}),
            }
          : null,
      })),

      payDeposit: (method, serverArrivalExpiresAt) => {
        const { activeBooking } = get();
        if (!activeBooking) return;
        set({
          lastPaymentMethod: method,
          appliedVoucherCode: null,
          activeBooking: {
            ...activeBooking,
            status: "paid",
            paymentMethod: method,
            arrivalExpiresAt: serverArrivalExpiresAt || (new Date(activeBooking.startTime || Date.now()).getTime() + 20 * 60 * 1000),
          },
        });
      },

      cancelBooking: () => {
        const { activeBooking, history } = get();
        if (!activeBooking) return;
        
        const isRefundable = activeBooking.status === "paid" || (Date.now() - activeBooking.createdAt) < 5 * 60 * 1000;
        
        set({
          activeBooking: null,
          appliedVoucherCode: null,
          history: [{ ...activeBooking, status: isRefundable ? "refunded" : "forfeited" }, ...history],
        });
      },

      releaseSpot: () => {
        set({ activeBooking: null, appliedVoucherCode: null });
      },

      lateIPNRefund: () => {
        const { activeBooking, history } = get();
        if (!activeBooking) return;
        set({
          activeBooking: null,
          appliedVoucherCode: null,
          history: [{ ...activeBooking, status: "cancelled" }, ...history],
        });
      },

      markEntered: () => {
        const { activeBooking } = get();
        if (!activeBooking) return;
        set({
          activeBooking: { ...activeBooking, status: "entered", enteredAt: Date.now() },
        });
      },

      markCompleted: () => {
        const { activeBooking, history } = get();
        if (!activeBooking) return;
        set({
          activeBooking: null,
          appliedVoucherCode: null,
          history: [{ ...activeBooking, status: "completed", exitedAt: Date.now() }, ...history],
        });
      },

      markExpired: () => {
        const { activeBooking, history } = get();
        if (!activeBooking) return;
        set({
          activeBooking: null,
          appliedVoucherCode: null,
          history: [{ ...activeBooking, status: "forfeited" }, ...history],
        });
      },

      fastForward: () => {
        const { activeBooking } = get();
        if (!activeBooking) return;
        set({
          activeBooking: { ...activeBooking, arrivalExpiresAt: Date.now() - 1000 }
        });
      },

      completeBooking: () => {
        const { activeBooking, history } = get();
        if (!activeBooking) return;
        set({
          activeBooking: null,
          appliedVoucherCode: null,
          history: [{ ...activeBooking, status: "completed" }, ...history],
        });
      },

      addToast: (message, type = "info") => {
        const existing = get().toasts;
        if (existing.some((t) => t.message === message && t.type === type)) {
          return;
        }
        const id = Math.random().toString();
        set({ toasts: [{ id, message, type }] });
        setTimeout(() => get().removeToast(id), 3000);
      },

      removeToast: (id) => {
        set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
      },

      clearToasts: () => {
        set({ toasts: [] });
      },

      tick: () => {
        const { activeBooking, history, addToast } = get();
        if (!activeBooking) return;
        const now = Date.now();
        
        if (activeBooking.status === "holding" && now > activeBooking.holdExpiresAt) {
          addToast("Hết thời gian giữ chỗ. Đã tự động hủy.", "error");
          set({
            activeBooking: null,
            appliedVoucherCode: null,
            history: [{ ...activeBooking, status: "cancelled" }, ...history],
          });
        }
        
        if (activeBooking.status === "paid" && activeBooking.arrivalExpiresAt && now > activeBooking.arrivalExpiresAt) {
          addToast("Quá thời gian đến bãi. Tiền cọc đã bị giữ lại.", "error");
          set({
            activeBooking: null,
            appliedVoucherCode: null,
            history: [{ ...activeBooking, status: "forfeited" }, ...history],
          });
        }
      },
    }),
    {
      name: "ez-space-storage",
      version: 3,
      onRehydrateStorage: () => (state) => {
        if (state) {
          const key = getUserChatKey(state.user);
          const histories = state.chatHistories || {};
          state.aiMessages = histories[key] || [];
          state.appliedVoucherCode = null;

          // Tải đúng danh sách tài khoản thanh toán của user này khi tải lại trang
          const paymentMap = state.userPaymentAccounts || {};
          state.savedPaymentAccounts = paymentMap[key] || [];
        }
      },
      partialize: (state) =>
        Object.fromEntries(
          Object.entries(state).filter(([k]) => k !== "toasts" && k !== "appliedVoucherCode")
        ) as any,
      migrate: (persistedState: any) => {
        if (persistedState) {
          if (Array.isArray(persistedState.vehicles)) {
            // Remove old hardcoded mock vehicles
            persistedState.vehicles = persistedState.vehicles.filter((v: any) => {
              const isMockId = v.id === "v1" || v.id === "v2" || v.id === "v3";
              const isMockPlate = v.plate === "43A-123.45" && v.name === "Toyota Fortuner";
              return !isMockId && !isMockPlate;
            });
          }
          if (!persistedState.chatHistories) {
            persistedState.chatHistories = {};
          }
          if (!persistedState.userPaymentAccounts) {
            persistedState.userPaymentAccounts = {};
            if (Array.isArray(persistedState.savedPaymentAccounts) && persistedState.savedPaymentAccounts.length > 0) {
              const key = getUserChatKey(persistedState.user);
              persistedState.userPaymentAccounts[key] = persistedState.savedPaymentAccounts;
            }
          }
          if (Array.isArray(persistedState.aiMessages) && persistedState.aiMessages.length > 0) {
            const key = getUserChatKey(persistedState.user);
            if (!persistedState.chatHistories[key] || persistedState.chatHistories[key].length === 0) {
              persistedState.chatHistories[key] = persistedState.aiMessages;
            }
          }
        }
        return persistedState;
      },
    }
  )
);
