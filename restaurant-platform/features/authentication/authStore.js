"use client";

import { create } from "zustand";
import { apiRequest } from "@/services/api";

export const ROLE_HOME_ROUTE = {
  owner: "/admin",
  admin: "/admin",
  manager: "/manager",
  reception: "/manager",
  waiter: "/waiter",
  kitchen: "/kitchen"
};

export const useAuthStore = create((set, get) => ({
  user: null,
  tenant: null,
  restaurant: null,
  branches: [],
  activeBranch: null,
  role: null,
  permissions: [],
  loading: true,
  initialized: false,

  hydrateSession: async () => {
    try {
      set({ loading: true });
      const data = await apiRequest("/auth/me");
      if (data.activeBranch?.id && typeof window !== "undefined") {
        window.localStorage.setItem("tableos_branch_id", data.activeBranch.id);
      }
      set({
        user: data.user,
        tenant: data.tenant,
        restaurant: data.restaurant,
        branches: data.branches || [],
        activeBranch: data.activeBranch,
        role: data.role,
        permissions: data.permissions || [],
        loading: false,
        initialized: true
      });
      return data;
    } catch {
      set({
        user: null,
        tenant: null,
        restaurant: null,
        branches: [],
        activeBranch: null,
        role: null,
        permissions: [],
        loading: false,
        initialized: true
      });
      return null;
    }
  },

  login: async (email, password) => {
    const data = await apiRequest("/auth/login", {
      method: "POST",
      body: { email, password }
    });
    if (typeof window !== "undefined" && data.activeBranch?.id) {
      window.localStorage.setItem("tableos_branch_id", data.activeBranch.id);
    }
    set({
      user: data.user,
      tenant: data.tenant,
      restaurant: data.restaurant,
      branches: data.branches || [],
      activeBranch: data.activeBranch,
      role: data.role,
      permissions: data.permissions || [],
      loading: false,
      initialized: true
    });
    return data;
  },

  registerOwner: async (payload) => {
    const data = await apiRequest("/auth/register", {
      method: "POST",
      body: payload
    });
    if (typeof window !== "undefined" && data.activeBranch?.id) {
      window.localStorage.setItem("tableos_branch_id", data.activeBranch.id);
    }
    set({
      user: data.user,
      tenant: data.tenant,
      restaurant: data.restaurant,
      branches: data.branches || [],
      activeBranch: data.activeBranch,
      role: data.role,
      permissions: data.permissions || [],
      loading: false,
      initialized: true
    });
    return data;
  },

  switchBranch: async (branchId) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem("tableos_branch_id", branchId);
    }
    await get().hydrateSession();
  },

  changePassword: async (currentPassword, newPassword) => {
    const data = await apiRequest("/auth/change-password", {
      method: "POST",
      body: { currentPassword, newPassword }
    });
    await get().hydrateSession();
    return data;
  },

  logout: async () => {
    await apiRequest("/auth/logout", { method: "POST" }).catch(() => {});
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("tableos_branch_id");
    }
    set({
      user: null,
      tenant: null,
      restaurant: null,
      branches: [],
      activeBranch: null,
      role: null,
      permissions: []
    });
  },

  logoutAll: async () => {
    await apiRequest("/auth/logout-all", { method: "POST" }).catch(() => {});
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("tableos_branch_id");
    }
    set({
      user: null,
      tenant: null,
      restaurant: null,
      branches: [],
      activeBranch: null,
      role: null,
      permissions: []
    });
  }
}));
