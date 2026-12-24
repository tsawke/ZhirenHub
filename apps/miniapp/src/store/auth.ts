import Taro from "@tarojs/taro";
import { create } from "zustand";
import { POLICY_STORAGE_REVISION } from "@zhiren-hub/contracts";
import { api } from "../services/api";

const POLICY_REVISION_STORAGE_KEY = "zhirenhub.policyRevision";

export type AuthUser = {
  id: string;
  displayName: string;
  platformRole: string;
};

type AuthState = {
  token: string;
  user: AuthUser | null;
  hydrated: boolean;
  hydrate: () => void;
  login: (personaId: string) => Promise<void>;
  cloudLogin: (policyConsents: {
    userServiceAgreementVersion: string;
    privacyPolicyVersion: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  token: "",
  user: null,
  hydrated: false,
  hydrate: () => {
    const policyRevision = Taro.getStorageSync(POLICY_REVISION_STORAGE_KEY) || "";
    const policyIsCurrent = policyRevision === POLICY_STORAGE_REVISION;
    const token = policyIsCurrent ? Taro.getStorageSync("zhirenhub.token") || "" : "";
    const user = policyIsCurrent ? Taro.getStorageSync("zhirenhub.user") || null : null;
    if (!policyIsCurrent) {
      Taro.removeStorageSync("zhirenhub.token");
      Taro.removeStorageSync("zhirenhub.user");
    }
    set({ token, user, hydrated: true });
  },
  login: async (personaId: string) => {
    const result = await api.devLogin(personaId);
    Taro.setStorageSync("zhirenhub.token", result.token);
    Taro.setStorageSync("zhirenhub.user", result.user);
    Taro.setStorageSync(POLICY_REVISION_STORAGE_KEY, POLICY_STORAGE_REVISION);
    set({ token: result.token, user: result.user });
  },
  cloudLogin: async (policyConsents) => {
    const result = await api.cloudLogin(undefined, policyConsents);
    Taro.setStorageSync("zhirenhub.token", result.token);
    Taro.setStorageSync("zhirenhub.user", result.user);
    Taro.setStorageSync(POLICY_REVISION_STORAGE_KEY, POLICY_STORAGE_REVISION);
    set({ token: result.token, user: result.user });
  },
  logout: async () => {
    if (get().token) await api.logout();
    Taro.removeStorageSync("zhirenhub.token");
    Taro.removeStorageSync("zhirenhub.user");
    Taro.removeStorageSync(POLICY_REVISION_STORAGE_KEY);
    set({ token: "", user: null });
    Taro.reLaunch({ url: "/pages/login/index" });
  }
}));
